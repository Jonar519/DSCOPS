"use client";

/**
 * Proyectos, documentos y guardado automático. Los componentes solo pintan.
 *
 *   escribir ──► queueSave (800 ms) ──► PATCH del documento activo
 *   compilar ──► snapshot            ──► versión en el historial
 *
 * Si la API de proyectos no responde, `unavailable` es true y el editor sigue
 * funcionando sin guardar (como un borrador temporal).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { mirror, restoreFromMirror } from "@/lib/mirror";
import { DEFAULT_SAMPLE } from "@/lib/samples";
import type { VersionMeta, Workspace } from "@/lib/types";

export type SaveState = "saved" | "dirty" | "saving" | "error";

interface Active {
  projectId: string;
  documentId: string;
}

const LAST_KEY = "dscops:last";
const SAVE_DELAY_MS = 800;
const SAVE_RETRY_MS = 5000;
const STORAGE_POLL_MS = 20_000;

function recall(): Active | null {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as Active | null;
  } catch {
    return null;
  }
}

function remember(active: Active | null) {
  try {
    if (active) localStorage.setItem(LAST_KEY, JSON.stringify(active));
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* sin persistencia: solo se pierde la última selección */
  }
}

/** `onOpen` recibe el texto de cada documento que se abre (o se restaura). */
export function useWorkspace(onOpen: (source: string) => void) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const [save, setSave] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);

  // Los temporizadores leen refs: un valor de estado quedaría desactualizado.
  const activeRef = useRef<Active | null>(null);
  const pending = useRef<string | null>(null); // texto que aún no se guardó
  const lastSaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const started = useRef(false);
  const treeRef = useRef<Workspace | null>(null);
  useEffect(() => {
    treeRef.current = workspace;
  }, [workspace]);
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });

  /** Nombres (no ids) de un proyecto/documento: la copia del navegador se guarda por nombre. */
  const namesOf = useCallback((projectId: string, documentId?: string) => {
    const entry = treeRef.current?.projects.find((p) => p.project.id === projectId);
    return {
      project: entry?.project.name,
      doc: documentId ? entry?.documents.find((d) => d.id === documentId)?.name : undefined,
    };
  }, []);

  /** Ejecuta `change` sobre la copia solo si la API guarda en memoria. */
  const track = useCallback((change: () => void) => {
    if (treeRef.current?.storage.mode === "memory") change();
  }, []);

  const refresh = useCallback(async () => {
    const next = await api.workspace();
    setWorkspace(next);
    return next;
  }, []);

  const guard = useCallback(async (work: () => Promise<void>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  /* ------------------------------- guardado ------------------------------- */
  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const target = activeRef.current;
    const text = pending.current;
    if (!target || text === null) return;
    pending.current = null;
    setSave("saving");
    try {
      await api.updateDocument(target.projectId, target.documentId, { source: text });
      lastSaved.current = text;
      track(() => {
        const n = namesOf(target.projectId, target.documentId);
        if (n.project && n.doc) mirror.saveDoc(n.project, n.doc, text);
      });
      setSave(pending.current === null ? "saved" : "dirty");
      // Solo cambia el tamaño que se ve en el árbol: no hace falta pedirlo de nuevo.
      setWorkspace((w) =>
        w && {
          ...w,
          projects: w.projects.map((p) => ({
            ...p,
            documents: p.documents.map((d) => (d.id === target.documentId ? { ...d, size: text.length } : d)),
          })),
        },
      );
    } catch (e) {
      pending.current ??= text;
      setSave("error");
      setError((e as Error).message);
      timer.current = setTimeout(() => void flush(), SAVE_RETRY_MS);
    }
  }, [track, namesOf]);

  const queueSave = useCallback(
    (source: string) => {
      if (!activeRef.current) return;
      if (source === lastSaved.current) {
        pending.current = null;
        setSave("saved");
        return;
      }
      pending.current = source;
      setSave("dirty");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  /* ------------------------------ abrir/cerrar ----------------------------- */
  const open = useCallback(
    async (projectId: string, documentId: string) => {
      await flush();
      const document = await api.getDocument(projectId, documentId);
      const next = { projectId, documentId };
      activeRef.current = next;
      setActive(next);
      lastSaved.current = document.source;
      pending.current = null;
      setSave("saved");
      remember(next);
      onOpenRef.current(document.source);
    },
    [flush],
  );

  const close = useCallback(() => {
    activeRef.current = null;
    pending.current = null;
    lastSaved.current = null;
    setActive(null);
    setSave("saved");
    remember(null);
  }, []);

  /** Abre el primer documento que quede, o cierra el editor si no hay ninguno. */
  const openAnyOrClose = useCallback(
    async (tree: Workspace) => {
      const first = tree.projects.flatMap((p) =>
        p.documents.map((d) => ({ projectId: p.project.id, documentId: d.id })),
      )[0];
      if (first) await open(first.projectId, first.documentId);
      else close();
    },
    [open, close],
  );

  /* ------------------------------ carga inicial ---------------------------- */
  const load = useCallback(async () => {
    try {
      let tree = await api.workspace();
      // La API perdió su memoria (reinicio o instancia nueva): se recupera la copia del navegador.
      if (tree.storage.mode === "memory" && (await restoreFromMirror(tree))) tree = await api.workspace();
      if (!tree.projects.length) {
        const project = await api.createProject("Mi proyecto");
        await api.createDocument(project.id, "app.dscops", DEFAULT_SAMPLE.source);
        tree = await api.workspace();
        if (tree.storage.mode === "memory") mirror.saveDoc("Mi proyecto", "app.dscops", DEFAULT_SAMPLE.source);
      }
      setWorkspace(tree);
      const last = recall();
      const exists = tree.projects.some(
        (p) => p.project.id === last?.projectId && p.documents.some((d) => d.id === last?.documentId),
      );
      if (last && exists) await open(last.projectId, last.documentId);
      else await openAnyOrClose(tree);
    } catch {
      setUnavailable(true);
    }
  }, [open, openAnyOrClose]);

  useEffect(() => {
    if (started.current) return; // StrictMode ejecuta los efectos dos veces en desarrollo
    started.current = true;
    void load();
  }, [load]);

  /** Botón «Reintentar» cuando no se pudieron cargar los proyectos. */
  const retry = useCallback(() => {
    setUnavailable(false);
    void load();
  }, [load]);

  // Guardar al ocultar la pestaña: el temporizador podría no llegar a dispararse.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  // Estado del almacenamiento: puede cambiar sin que el usuario haga nada (la BD cae y vuelve).
  useEffect(() => {
    const id = setInterval(() => {
      api
        .storage()
        .then((storage) => setWorkspace((w) => (w ? { ...w, storage } : w)))
        .catch(() => undefined);
    }, STORAGE_POLL_MS);
    return () => clearInterval(id);
  }, []);

  /* -------------------------------- acciones ------------------------------- */
  const createProject = useCallback(
    (name: string) =>
      guard(async () => {
        await api.createProject(name);
        track(() => mirror.addProject(name));
        await refresh();
      }),
    [guard, refresh, track],
  );

  const renameProject = useCallback(
    (id: string, name: string) =>
      guard(async () => {
        const before = namesOf(id).project;
        await api.renameProject(id, name);
        track(() => before && mirror.renameProject(before, name));
        await refresh();
      }),
    [guard, refresh, track, namesOf],
  );

  const deleteProject = useCallback(
    (id: string) =>
      guard(async () => {
        const before = namesOf(id).project;
        await api.deleteProject(id);
        track(() => before && mirror.removeProject(before));
        const tree = await refresh();
        if (activeRef.current?.projectId === id) await openAnyOrClose(tree);
      }),
    [guard, refresh, openAnyOrClose, track, namesOf],
  );

  const createDocument = useCallback(
    (projectId: string, name: string, source = "") =>
      guard(async () => {
        await flush();
        const created = await api.createDocument(projectId, name, source);
        track(() => {
          const project = namesOf(projectId).project;
          if (project) mirror.saveDoc(project, created.name, source);
        });
        await refresh();
        await open(projectId, created.id);
      }),
    [guard, flush, refresh, open, track, namesOf],
  );

  const renameDocument = useCallback(
    (projectId: string, documentId: string, name: string) =>
      guard(async () => {
        const before = namesOf(projectId, documentId);
        const renamed = await api.updateDocument(projectId, documentId, { name });
        track(() => before.project && before.doc && mirror.renameDoc(before.project, before.doc, renamed.name));
        await refresh();
      }),
    [guard, refresh, track, namesOf],
  );

  const deleteDocument = useCallback(
    (projectId: string, documentId: string) =>
      guard(async () => {
        if (activeRef.current?.documentId === documentId) {
          pending.current = null; // no tiene sentido guardar lo que se va a borrar
          if (timer.current) clearTimeout(timer.current);
        }
        const before = namesOf(projectId, documentId);
        await api.deleteDocument(projectId, documentId);
        track(() => before.project && before.doc && mirror.removeDoc(before.project, before.doc));
        const tree = await refresh();
        if (activeRef.current?.documentId === documentId) await openAnyOrClose(tree);
      }),
    [guard, refresh, openAnyOrClose, track, namesOf],
  );

  const openDocument = useCallback(
    (projectId: string, documentId: string) => guard(() => open(projectId, documentId)),
    [guard, open],
  );

  /** Guarda el texto actual en el historial. Sin efecto si no cambió o no hay documento. */
  const snapshot = useCallback(
    async (label: string) => {
      const target = activeRef.current;
      if (!target) return;
      await flush();
      await api.snapshot(target.projectId, target.documentId, label).catch(() => undefined);
    },
    [flush],
  );

  const listVersions = useCallback(async (): Promise<VersionMeta[]> => {
    const target = activeRef.current;
    if (!target) return [];
    await flush();
    return api.versions(target.projectId, target.documentId);
  }, [flush]);

  const restoreVersion = useCallback(
    (versionId: string) =>
      guard(async () => {
        const target = activeRef.current;
        if (!target) return;
        const version = await api.version(target.projectId, target.documentId, versionId);
        onOpenRef.current(version.source); // el editor cambia y el guardado automático lo persiste
      }),
    [guard],
  );

  const syncStorage = useCallback(
    () =>
      guard(async () => {
        const storage = await api.sync();
        setWorkspace((w) => (w ? { ...w, storage } : w));
      }),
    [guard],
  );

  const activeName =
    workspace?.projects.flatMap((p) => p.documents).find((d) => d.id === active?.documentId)?.name ?? null;

  return {
    workspace, unavailable, retry, active, activeName, save, error,
    dismissError: () => setError(null),
    queueSave, snapshot, listVersions, restoreVersion, syncStorage,
    openDocument, createProject, renameProject, deleteProject,
    createDocument, renameDocument, deleteDocument,
  };
}

export type WorkspaceApi = ReturnType<typeof useWorkspace>;
