/**
 * Copia de tus proyectos en este navegador (localStorage).
 *
 * Sin base de datos la API guarda en memoria, y en un servidor serverless esa memoria se pierde
 * o cambia de instancia. Mientras la API esté en modo `memory`, el navegador conserva una copia
 * por nombres (los ids cambian al recrear) y, si el servidor la perdió, la restaura.
 * Con PostgreSQL no se usa: la base ya es la fuente de verdad.
 *
 * shortcut: la copia no incluye el historial de versiones y, si un documento existe en ambos
 * lados, gana el del servidor. Sube a IndexedDB + historial si hace falta.
 */
import { api } from "./api";
import type { Workspace } from "./types";

const KEY = "dscops:mirror:v1";

interface MirrorProject {
  name: string;
  docs: { name: string; source: string }[];
}

function read(): MirrorProject[] {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(data) ? (data as MirrorProject[]) : [];
  } catch {
    return [];
  }
}

function update(change: (projects: MirrorProject[]) => void) {
  const projects = read();
  change(projects);
  try {
    localStorage.setItem(KEY, JSON.stringify(projects));
  } catch {
    /* sin espacio o bloqueado: seguimos sin copia, la API sigue siendo la principal */
  }
}

const find = (projects: MirrorProject[], name: string) => projects.find((p) => p.name === name);

export const mirror = {
  addProject(name: string) {
    update((all) => {
      if (!find(all, name)) all.push({ name, docs: [] });
    });
  },
  renameProject(from: string, to: string) {
    update((all) => {
      const project = find(all, from);
      if (project) project.name = to;
    });
  },
  removeProject(name: string) {
    update((all) => {
      const index = all.findIndex((p) => p.name === name);
      if (index >= 0) all.splice(index, 1);
    });
  },
  saveDoc(project: string, doc: string, source: string) {
    update((all) => {
      const target = find(all, project) ?? (all.push({ name: project, docs: [] }), all[all.length - 1]);
      const existing = target.docs.find((d) => d.name === doc);
      if (existing) existing.source = source;
      else target.docs.push({ name: doc, source });
    });
  },
  renameDoc(project: string, from: string, to: string) {
    update((all) => {
      const doc = find(all, project)?.docs.find((d) => d.name === from);
      if (doc) doc.name = to;
    });
  },
  removeDoc(project: string, doc: string) {
    update((all) => {
      const target = find(all, project);
      if (target) target.docs = target.docs.filter((d) => d.name !== doc);
    });
  },
};

/** Recrea en el servidor lo que la copia tiene y el servidor no. Devuelve true si creó algo. */
export async function restoreFromMirror(tree: Workspace): Promise<boolean> {
  let created = false;
  for (const saved of read()) {
    let projectId = tree.projects.find((p) => p.project.name === saved.name)?.project.id;
    const known = new Set(
      tree.projects.find((p) => p.project.id === projectId)?.documents.map((d) => d.name) ?? [],
    );
    try {
      if (!projectId) {
        projectId = (await api.createProject(saved.name)).id;
        created = true;
      }
      for (const doc of saved.docs) {
        if (known.has(doc.name)) continue;
        await api.createDocument(projectId, doc.name, doc.source);
        created = true;
      }
    } catch {
      /* límite alcanzado o nombre inválido: se omite ese proyecto y seguimos con los demás */
    }
  }
  return created;
}
