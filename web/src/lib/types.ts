/**
 * Tipos que devuelve la API de DSCOPS.
 * Son un espejo de src/dscops/interfaces/api/schemas.py.
 */

export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
  code: string; // p. ej. "SEC001", "SYN001", "SEM002"
  severity: Severity;
  message: string;
  line: number | null;
  column: number | null;
  length: number | null;
  hint: string | null;
}

export interface Artifact {
  path: string; // p. ej. "compose.yaml"
  content: string;
}

export interface CheckResponse {
  ok: boolean;
  diagnostics: Diagnostic[];
}

/** Un destino que no se generó; los demás sí. */
export interface SkippedTarget {
  target: string;
  diagnostics: Diagnostic[];
}

/** `ok` es true cuando se generaron todos los destinos pedidos. */
export interface CompileResponse extends CheckResponse {
  artifacts: Artifact[];
  targets: string[];
  skipped: SkippedTarget[];
}

export interface Target {
  name: string;
  description: string;
  aliases: string[];
}

export interface Health {
  status: string;
  version: string;
}

/* ----------------------------- proyectos y documentos ----------------------------- */

export interface ProjectInfo {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentMeta {
  id: string;
  project_id: string;
  name: string;
  size: number;
  updated_at: string;
}

export interface DocumentFull {
  id: string;
  project_id: string;
  name: string;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectTree {
  project: ProjectInfo;
  documents: DocumentMeta[];
}

export interface Limits {
  projects: number;
  documents_per_project: number;
  versions_per_document: number;
  workspace_chars: number;
  source_chars: number;
}

/** memory: volátil · postgres: durable · degraded: la base no responde y hay cola pendiente. */
export interface StorageInfo {
  mode: "memory" | "postgres" | "degraded";
  durable: boolean;
  pending: number;
}

export interface Workspace {
  projects: ProjectTree[];
  limits: Limits;
  storage: StorageInfo;
}

export interface VersionMeta {
  id: string;
  document_id: string;
  label: string;
  size: number;
  created_at: string;
}

export interface Version extends VersionMeta {
  source: string;
}

export interface SnapshotResult {
  created: boolean;
  version: VersionMeta | null;
}
