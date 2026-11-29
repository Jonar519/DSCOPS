/** Destinos que no se generaron y por qué. El resto de destinos sí se generó. */
import { TARGET_INFO } from "@/lib/catalog";
import type { SkippedTarget } from "@/lib/types";
import { IconAlert } from "../ui/Icons";

export function SkippedTargets({ skipped }: { skipped: SkippedTarget[] }) {
  if (!skipped.length) return null;
  return (
    <ul className="space-y-2 border-b border-line-soft p-3" aria-label="Destinos omitidos">
      {skipped.map(({ target, diagnostics }) => (
        <li key={target} className="rounded-md border border-amber/30 bg-amber/[0.07] p-3 text-sm">
          <p className="flex items-center gap-2 font-medium text-paper">
            <IconAlert size={14} className="shrink-0 text-amber" />
            {TARGET_INFO[target]?.label ?? target} no se generó
          </p>
          <ul className="mt-1.5 space-y-1 pl-6 text-pencil">
            {diagnostics.map((d, i) => (
              <li key={`${d.code}-${i}`}>
                <span className="font-mono text-xs text-amber">{d.code}</span> {d.message}
                {d.line ? <span className="text-pencil/70"> (línea {d.line})</span> : null}
                {d.hint && <span className="block text-xs text-pencil/80">{d.hint}</span>}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
