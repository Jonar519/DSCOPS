/** Dónde se guardan tus documentos: memoria temporal, PostgreSQL o PostgreSQL caído. */
import type { StorageInfo } from "@/lib/types";

const TEXT = {
  memory: {
    dot: "bg-amber",
    label: "Este navegador",
    help: "Tus documentos se guardan en este navegador y la API los mantiene en memoria. Si la API se reinicia, se restauran desde aquí. Otro navegador o equipo no los verá; con DATABASE_URL se guardan en PostgreSQL.",
  },
  postgres: {
    dot: "bg-pass",
    label: "PostgreSQL",
    help: "Los documentos se guardan en PostgreSQL.",
  },
  degraded: {
    dot: "bg-fail",
    label: "BD sin conexión",
    help: "PostgreSQL no responde. Tus cambios se guardan en memoria y se enviarán a la base al volver la conexión.",
  },
} as const;

export function StorageBadge({ storage, onSync }: { storage: StorageInfo; onSync: () => void }) {
  const info = TEXT[storage.mode];
  return (
    <span className="inline-flex items-center gap-2 text-xs text-pencil" title={info.help}>
      <span className={`size-2 rounded-full ${info.dot}`} aria-hidden="true" />
      <span>
        {info.label}
        {storage.mode === "degraded" && ` · ${storage.pending} en cola`}
      </span>
      {storage.mode === "degraded" && (
        <button
          type="button"
          onClick={onSync}
          className="rounded border border-line px-1.5 py-0.5 text-[11px] text-paper hover:border-amber hover:text-amber"
        >
          Sincronizar
        </button>
      )}
    </span>
  );
}
