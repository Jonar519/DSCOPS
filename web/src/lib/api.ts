/**
 * Cliente HTTP de la API de DSCOPS.
 *
 * Todas las rutas empiezan por /api: next.config.ts las reenvía a FastAPI.
 * Por eso aquí nunca aparece "localhost:8000".
 */
import type {
  CheckResponse,
  CompileResponse,
  DocumentFull,
  Health,
  ProjectInfo,
  SnapshotResult,
  StorageInfo,
  Target,
  Version,
  VersionMeta,
  Workspace,
} from "./types";
import { getWorkspaceId } from "./workspace-id";

const BASE = "/api";
// Margen para el arranque en frío de una función serverless.
const TIMEOUT_MS = 20_000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "X-Workspace-Id": getWorkspaceId(),
        ...init?.headers,
      },
    });
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === "TimeoutError";
    const status = timedOut ? TIMEOUT_ERROR : NETWORK_ERROR;
    throw new ApiError(status, explain(status, null));
  }

  if (response.status === 204) return undefined as T;

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    // Next.js responde 5xx sin JSON cuando no puede llegar a FastAPI.
    throw new ApiError(response.status, explain(response.status, null));
  }

  if (!response.ok) {
    // FastAPI: `detail` es un texto nuestro (en español) o, en un 422 de validación, una lista en inglés.
    const detail = (data as { detail?: unknown }).detail;
    throw new ApiError(response.status, explain(response.status, typeof detail === "string" ? detail : null));
  }
  return data as T;
}

/** Códigos propios (no HTTP) para los fallos que ocurren antes de recibir respuesta. */
export const NETWORK_ERROR = 0;
export const TIMEOUT_ERROR = -1;

/**
 * Texto para personas: qué pasó y qué hacer, sin códigos HTTP ni jerga.
 * `detail` solo se muestra si lo escribimos nosotros en español (409 y 422 de la API).
 */
function explain(status: number, detail: string | null): string {
  switch (status) {
    case NETWORK_ERROR:
      return "No pudimos conectar con el servicio. Revisa tu conexión a internet e inténtalo de nuevo.";
    case TIMEOUT_ERROR:
      return "El servicio está tardando más de lo normal; puede estar despertando. Inténtalo de nuevo en unos segundos.";
    case 404:
      return "No encontramos lo que buscabas. Puede que se haya borrado desde otra pestaña.";
    case 409:
    case 422:
      return detail ?? "No se pudo completar la acción. Revisa lo que escribiste e inténtalo de nuevo.";
    case 502:
    case 503:
    case 504:
      return "El servicio no responde ahora mismo. Inténtalo de nuevo en unos segundos.";
    default:
      return "Algo falló de nuestro lado. Inténtalo de nuevo; tu trabajo no se ha perdido.";
  }
}

/** Error con el código HTTP, para distinguir 404/409/422 de un fallo de red. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const doc = (projectId: string, documentId: string) => `/v1/projects/${projectId}/documents/${documentId}`;

export const api = {
  health: () => request<Health>("/health"),
  targets: () => request<Target[]>("/v1/targets"),
  check: (source: string) => request<CheckResponse>("/v1/check", json("POST", { source })),
  compile: (source: string, targets: string[], strict: boolean) =>
    request<CompileResponse>("/v1/compile", json("POST", { source, targets, strict })),

  workspace: () => request<Workspace>("/v1/workspace"),
  storage: () => request<StorageInfo>("/v1/storage"),
  sync: () => request<StorageInfo>("/v1/storage/sync", { method: "POST" }),

  createProject: (name: string) => request<ProjectInfo>("/v1/projects", json("POST", { name })),
  renameProject: (id: string, name: string) =>
    request<ProjectInfo>(`/v1/projects/${id}`, json("PATCH", { name })),
  deleteProject: (id: string) => request<void>(`/v1/projects/${id}`, { method: "DELETE" }),

  createDocument: (projectId: string, name: string, source: string) =>
    request<DocumentFull>(`/v1/projects/${projectId}/documents`, json("POST", { name, source })),
  getDocument: (projectId: string, documentId: string) =>
    request<DocumentFull>(doc(projectId, documentId)),
  updateDocument: (projectId: string, documentId: string, patch: { name?: string; source?: string }) =>
    request<DocumentFull>(doc(projectId, documentId), json("PATCH", patch)),
  deleteDocument: (projectId: string, documentId: string) =>
    request<void>(doc(projectId, documentId), { method: "DELETE" }),

  snapshot: (projectId: string, documentId: string, label: string) =>
    request<SnapshotResult>(`${doc(projectId, documentId)}/versions`, json("POST", { label })),
  versions: (projectId: string, documentId: string) =>
    request<VersionMeta[]>(`${doc(projectId, documentId)}/versions`),
  version: (projectId: string, documentId: string, versionId: string) =>
    request<Version>(`${doc(projectId, documentId)}/versions/${versionId}`),
};
