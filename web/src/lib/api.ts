/**
 * Cliente HTTP de la API de DSCOPS.
 *
 * Todas las rutas empiezan por /api: next.config.ts las reenvía a FastAPI.
 * Por eso aquí nunca aparece "localhost:8000".
 */
import type { CheckResponse, CompileResponse, Health, Target } from "./types";

const BASE = "/api";
// Margen para el arranque en frío de una función serverless.
const TIMEOUT_MS = 20_000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") {
      throw new Error("La API tardó demasiado en responder. Inténtalo de nuevo.");
    }
    throw new Error("No hay conexión con la API de DSCOPS.");
  }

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
    throw new Error(`HTTP ${response.status}: ${text}`);
  }
  return data as T;
}

export const api = {
  health: () => request<Health>("/health"),
  targets: () => request<Target[]>("/v1/targets"),
  check: (source: string) =>
    request<CheckResponse>("/v1/check", {
      method: "POST",
      body: JSON.stringify({ source }),
    }),
  compile: (source: string, targets: string[]) =>
    request<CompileResponse>("/v1/compile", {
      method: "POST",
      body: JSON.stringify({ source, targets }),
    }),
};
