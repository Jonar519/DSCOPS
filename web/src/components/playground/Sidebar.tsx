"use client";

/** Árbol de proyectos (carpetas) y documentos del workspace. */
import { useEffect, useState } from "react";
import { getWorkspaceId } from "@/lib/workspace-id";
import type { WorkspaceApi } from "@/hooks/useWorkspace";
import type { ProjectTree } from "@/lib/types";
import { IconAlert, IconChevron, IconFile, IconFolder, IconPencil, IconPlus, IconTrash, IconX } from "../ui/Icons";

type Editing =
  | { kind: "new-project" }
  | { kind: "rename-project"; id: string }
  | { kind: "new-document"; projectId: string }
  | { kind: "rename-document"; id: string };

export function Sidebar({ workspace: ws }: { workspace: WorkspaceApi }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);

  const tree = ws.workspace;
  const limits = tree?.limits;
  const atProjectLimit = !!tree && !!limits && tree.projects.length >= limits.projects;
  const done = () => setEditing(null);

  // Se lee tras montar: en el servidor no hay localStorage y el id sería distinto.
  const [device, setDevice] = useState("");
  useEffect(() => setDevice(getWorkspaceId().slice(0, 6)), []);

  const toggle = (id: string) =>
    setCollapsed((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-line-soft px-3 py-2.5">
        <h2 className="text-xs font-medium uppercase tracking-wider text-pencil">Proyectos</h2>
        <IconButton
          label={atProjectLimit ? `Máximo ${limits?.projects} proyectos` : "Nuevo proyecto"}
          disabled={!tree || atProjectLimit}
          onClick={() => setEditing({ kind: "new-project" })}
        >
          <IconPlus size={14} />
        </IconButton>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
        {ws.unavailable ? (
          <p className="m-2 flex gap-2 rounded-md border border-amber/30 bg-amber/[0.07] p-3 text-xs text-paper">
            <IconAlert size={14} className="mt-0.5 shrink-0 text-amber" />
            <span>
              No pudimos cargar tus proyectos. Puedes seguir escribiendo, pero no se guardará nada hasta que
              vuelva la conexión.
              <button
                type="button"
                onClick={ws.retry}
                className="mt-2 block rounded border border-line px-2 py-1 text-[11px] hover:border-brand hover:text-brand"
              >
                Reintentar
              </button>
            </span>
          </p>
        ) : !tree ? (
          <SkeletonRows />
        ) : (
          <>
            {editing?.kind === "new-project" && (
              <Row indent={0}>
                <IconFolder size={14} className="shrink-0 text-brand" />
                <InlineName
                  placeholder="Nombre del proyecto"
                  onCommit={(name) => {
                    void ws.createProject(name);
                    done();
                  }}
                  onCancel={done}
                />
              </Row>
            )}
            {tree.projects.length === 0 && !editing && (
              <p className="px-3 py-4 text-xs text-pencil">Aún no tienes proyectos. Crea uno con +.</p>
            )}
            {tree.projects.map((entry) => (
              <ProjectNode
                key={entry.project.id}
                entry={entry}
                ws={ws}
                open={!collapsed.includes(entry.project.id)}
                onToggle={() => toggle(entry.project.id)}
                editing={editing}
                setEditing={setEditing}
              />
            ))}
          </>
        )}
      </div>

      {tree && limits && (
        <div className="space-y-0.5 border-t border-line-soft px-3 py-2 text-[11px] text-pencil/80">
          <p>
            {tree.projects.length}/{limits.projects} proyectos · hasta {limits.documents_per_project} documentos cada uno
          </p>
          <p
            title="No hay cuentas: tus proyectos están ligados a este navegador. Otro navegador o equipo tiene su propio perfil y no ve estos proyectos."
          >
            Perfil de este dispositivo{device && <> · <span className="font-mono">#{device}</span></>}
          </p>
        </div>
      )}

      {ws.error && (
        <p
          role="alert"
          className="flex items-start gap-2 border-t border-fail/30 bg-fail/10 px-3 py-2 text-xs text-paper"
        >
          <span className="flex-1">{ws.error}</span>
          <button type="button" onClick={ws.dismissError} aria-label="Cerrar" className="text-pencil hover:text-paper">
            <IconX size={12} />
          </button>
        </p>
      )}
    </div>
  );
}

function ProjectNode({
  entry,
  ws,
  open,
  onToggle,
  editing,
  setEditing,
}: {
  entry: ProjectTree;
  ws: WorkspaceApi;
  open: boolean;
  onToggle: () => void;
  editing: Editing | null;
  setEditing: (e: Editing | null) => void;
}) {
  const { project, documents } = entry;
  const limit = ws.workspace?.limits.documents_per_project ?? Infinity;
  const renaming = editing?.kind === "rename-project" && editing.id === project.id;
  const addingDocument = editing?.kind === "new-document" && editing.projectId === project.id;
  const done = () => setEditing(null);

  return (
    <div className="mb-1">
      <Row indent={0} group>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={open ? `Contraer ${project.name}` : `Expandir ${project.name}`}
          className="shrink-0 text-pencil hover:text-paper"
        >
          <IconChevron size={13} className={`transition-transform ${open ? "" : "-rotate-90"}`} />
        </button>
        <IconFolder size={14} className="shrink-0 text-brand" />
        {renaming ? (
          <InlineName
            initial={project.name}
            onCommit={(name) => {
              void ws.renameProject(project.id, name);
              done();
            }}
            onCancel={done}
          />
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-medium" title={project.name}>
              {project.name}
            </span>
            <Actions>
              <IconButton
                label={documents.length >= limit ? `Máximo ${limit} documentos` : "Nuevo documento"}
                disabled={documents.length >= limit}
                onClick={() => {
                  setEditing({ kind: "new-document", projectId: project.id });
                }}
              >
                <IconPlus size={13} />
              </IconButton>
              <IconButton label="Renombrar proyecto" onClick={() => setEditing({ kind: "rename-project", id: project.id })}>
                <IconPencil size={13} />
              </IconButton>
              <IconButton
                label="Eliminar proyecto"
                danger
                onClick={() => {
                  if (window.confirm(`¿Eliminar «${project.name}» y sus ${documents.length} documento(s)?`)) {
                    void ws.deleteProject(project.id);
                  }
                }}
              >
                <IconTrash size={13} />
              </IconButton>
            </Actions>
          </>
        )}
      </Row>

      {open && (
        <div role="group" aria-label={`Documentos de ${project.name}`}>
          {documents.map((doc) => {
            const isActive = ws.active?.documentId === doc.id;
            const renamingDoc = editing?.kind === "rename-document" && editing.id === doc.id;
            return (
              <Row key={doc.id} indent={1} group active={isActive}>
                <IconFile size={13} className={`shrink-0 ${isActive ? "text-brand" : "text-pencil"}`} />
                {renamingDoc ? (
                  <InlineName
                    initial={doc.name}
                    onCommit={(name) => {
                      void ws.renameDocument(project.id, doc.id, name);
                      done();
                    }}
                    onCancel={done}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void ws.openDocument(project.id, doc.id)}
                      aria-current={isActive ? "true" : undefined}
                      className="min-w-0 flex-1 truncate text-left text-sm"
                      title={doc.name}
                    >
                      {doc.name}
                    </button>
                    <Actions>
                      <IconButton label="Renombrar documento" onClick={() => setEditing({ kind: "rename-document", id: doc.id })}>
                        <IconPencil size={12} />
                      </IconButton>
                      <IconButton
                        label="Eliminar documento"
                        danger
                        onClick={() => {
                          if (window.confirm(`¿Eliminar «${doc.name}» y su historial?`)) {
                            void ws.deleteDocument(project.id, doc.id);
                          }
                        }}
                      >
                        <IconTrash size={12} />
                      </IconButton>
                    </Actions>
                  </>
                )}
              </Row>
            );
          })}
          {addingDocument && (
            <Row indent={1}>
              <IconFile size={13} className="shrink-0 text-pencil" />
              <InlineName
                placeholder="nombre.dscops"
                onCommit={(name) => {
                  void ws.createDocument(project.id, name);
                  done();
                }}
                onCancel={done}
              />
            </Row>
          )}
          {documents.length === 0 && !addingDocument && (
            <p className="py-1 pl-9 text-xs text-pencil/70">Sin documentos</p>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ piezas pequeñas ----------------------------- */

function Row({
  children,
  indent,
  group,
  active,
}: {
  children: React.ReactNode;
  indent: 0 | 1;
  group?: boolean;
  active?: boolean;
}) {
  return (
    <div
      className={`${group ? "group" : ""} flex items-center gap-1.5 rounded-md py-1 pr-1.5 ${
        indent ? "ml-4 pl-3" : "pl-1.5"
      } ${active ? "bg-ink-soft text-paper shadow-[inset_2px_0_0_var(--color-brand)]" : "text-pencil hover:bg-ink-soft/60 hover:text-paper"}`}
    >
      {children}
    </div>
  );
}

function Actions({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
      {children}
    </span>
  );
}

function IconButton({
  label,
  onClick,
  children,
  disabled,
  danger,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`rounded p-1 text-pencil transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? "hover:bg-fail/15 hover:text-fail" : "hover:bg-line-soft hover:text-paper"
      }`}
    >
      {children}
    </button>
  );
}

/** Campo de texto en línea: Enter confirma, Esc cancela, salir del campo confirma. */
function InlineName({
  initial = "",
  placeholder,
  onCommit,
  onCancel,
}: {
  initial?: string;
  placeholder?: string;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [finished, setFinished] = useState(false);

  function commit() {
    if (finished) return;
    setFinished(true);
    const name = value.trim();
    if (name && name !== initial) onCommit(name);
    else onCancel();
  }

  return (
    <input
      autoFocus
      value={value}
      placeholder={placeholder}
      maxLength={64}
      aria-label={placeholder ?? "Nuevo nombre"}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") {
          setFinished(true);
          onCancel();
        }
      }}
      className="min-w-0 flex-1 rounded border border-brand/60 bg-ink px-1.5 py-0.5 text-sm text-paper outline-none placeholder:text-pencil/60"
    />
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-2 p-2" aria-hidden="true">
      {[70, 55, 62].map((w) => (
        <div key={w} className="h-5 animate-pulse rounded bg-ink-soft" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}
