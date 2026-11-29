"use client";

/** Historial del documento: una versión por compilación con cambios. */
import { useEffect, useState } from "react";
import type { VersionMeta } from "@/lib/types";
import { IconHistory } from "../ui/Icons";

const WHEN = new Intl.DateTimeFormat("es", { dateStyle: "short", timeStyle: "medium" });

interface HistoryProps {
  disabled: boolean;
  load: () => Promise<VersionMeta[]>;
  restore: (versionId: string) => Promise<void>;
}

export function History({ disabled, load, restore }: HistoryProps) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<VersionMeta[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    setVersions(null);
    setFailed(false);
    load().then(setVersions).catch(() => setFailed(true));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, load]);

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-paper transition-colors hover:border-pencil disabled:cursor-not-allowed disabled:opacity-50"
      >
        <IconHistory size={13} /> Historial
      </button>

      {open && (
        <>
          <button type="button" aria-label="Cerrar historial" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-30 mt-2 w-80 rounded-lg border border-line bg-ink-deep p-2 shadow-2xl">
            <p className="px-2 pb-2 pt-1 text-xs text-pencil">
              Se guarda una versión cada vez que compilas con cambios.
            </p>
            <div className="scroll-thin max-h-72 overflow-y-auto">
              {failed ? (
                <p className="px-2 py-3 text-sm text-fail">No pudimos cargar el historial. Cierra y vuelve a abrirlo.</p>
              ) : versions === null ? (
                <p className="px-2 py-3 text-sm text-pencil">Cargando…</p>
              ) : versions.length === 0 ? (
                <p className="px-2 py-3 text-sm text-pencil">Aún no hay versiones. Compila para crear la primera.</p>
              ) : (
                <ul>
                  {versions.map((v, i) => (
                    <li key={v.id} className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-ink-soft">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">
                          {v.label}
                          {i === 0 && <span className="ml-2 text-[11px] text-pass">más reciente</span>}
                        </p>
                        <p className="text-[11px] text-pencil">
                          {WHEN.format(new Date(v.created_at))} · {v.size.toLocaleString("es")} car.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void restore(v.id);
                          setOpen(false);
                        }}
                        className="shrink-0 rounded border border-line px-2 py-1 text-xs hover:border-brand hover:text-brand"
                      >
                        Restaurar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
