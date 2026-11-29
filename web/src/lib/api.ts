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
    if (e instanceof DOMException && e.name === "TimeoutError") {
      throw new Error("La API tardó demasiado en responder. Inténtalo de nuevo.");
    }
    throw new Error("No hay conexión con la API de DSCOPS.");
  }

  if (response.status === 204) return undefined as T;

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    // Next.js responde 5xx sin JSON cuando no puede llegar a FastAPI.
    throw new Error(`La API no respondió correctamente (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    // FastAPI: `detail` es un texto o, en un 422, una lista de {msg}.
    const detail = (data as { detail?: unknown }).detail;
    const text = Array.isArray(detail)
      ? detail.map((d: { msg?: string }) => d.msg ?? "dato inválido").join("; ")
      : typeof detail === "string"
        ? detail
        : "petición rechazada";
    throw new ApiError(response.status, text);
  }
  return data as T;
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
