"use client";

/**
 * Pantalla del playground, pensada para escritorio (como un IDE):
 *
 *   ┌ Proyectos ┐ ┌ Editor ───────────────┐ ┌ Resultado ────────────┐
 *   │ carpetas  │ │ documento · historial │ │ veredicto             │
 *   │ y archivos│ │ código                │ │ hallazgos             │
 *   │           │ │ destinos · botones    │ │ archivos generados    │
 *   └───────────┘ └───────────────────────┘ └───────────────────────┘
 *
 * Por debajo de `lg` las columnas se apilan y los proyectos pasan a un panel desplegable.
 */
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useCompiler, type Compiler } from "@/hooks/useCompiler";
import { useWorkspace, type SaveState } from "@/hooks/useWorkspace";
import { GITHUB_URL, MAX_SOURCE_LENGTH, TARGET_INFO } from "@/lib/catalog";
import type { Diagnostic } from "@/lib/types";
import { Button } from "../ui/Button";
import { Frame } from "../ui/Frame";
import {
  IconAlert, IconCheck, IconError, IconFolder, IconGithub, IconPlay, IconRefresh, IconShield, IconX,
} from "../ui/Icons";
import { Logo } from "../ui/Logo";
import { Artifacts } from "./Artifacts";
import { type EditorFocus, Editor } from "./Editor";
import { Findings } from "./Findings";
import { History } from "./History";
import { Sidebar } from "./Sidebar";
import { SkippedTargets } from "./SkippedTargets";
import { StorageBadge } from "./StorageBadge";
import { ApiStatus, SamplePicker, TargetPicker } from "./Toolbar";

export function Playground() {
  const compiler = useCompiler();
  const workspace = useWorkspace(compiler.setSource);
  const [focus, setFocus] = useState<EditorFocus | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);

  // Si el código cambia, la marca del hallazgo seleccionado ya no es fiable.
  useEffect(() => {
    setFocus(null);
    setActiveKey(null);
  }, [compiler.source]);

  // Guardado automático del documento abierto.
  const { queueSave, snapshot } = workspace;
  useEffect(() => {
    queueSave(compiler.source);
  }, [compiler.source, queueSave]);

  // Compilar también deja una versión en el historial.
  const { compile, check } = compiler;
  const run = useCallback(async () => {
    await compile();
    void snapshot("compilación");
  }, [compile, snapshot]);

  // Atajos: Ctrl+Enter compila, Ctrl+Shift+Enter valida.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "Enter") return;
      e.preventDefault();
      if (e.shiftKey) void check();
      else void run();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run, check]);

  function selectFinding(d: Diagnostic, key: string) {
    setActiveKey(key);
    setFocus({ diagnostic: d, nonce: Date.now() });
  }

  function loadTemplate(id: string) {
    const replacing = compiler.source.trim().length > 0;
    if (replacing && !window.confirm("¿Reemplazar el contenido del documento por la plantilla?")) return;
    compiler.loadSample(id);
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <Header compiler={compiler} workspace={workspace} onToggleDrawer={() => setDrawer((v) => !v)} />

      <AnimatePresence>{compiler.health === "offline" && <OfflineNotice onRetry={compiler.retryConnection} />}</AnimatePresence>

      <main className="relative grid flex-1 gap-5 p-4 lg:min-h-0 lg:grid-cols-[17rem_minmax(0,1fr)_minmax(26rem,0.85fr)] lg:p-5">
        {/* ---------------------------- Proyectos --------------------------- */}
        <aside
          className={`${
            drawer ? "fixed inset-x-4 top-16 z-30 max-h-[70dvh] shadow-2xl" : "hidden"
          } lg:static lg:z-auto lg:block lg:max-h-none lg:min-h-0 lg:shadow-none`}
        >
          <Frame label="proyectos" className="flex h-full min-h-0 flex-col bg-ink-deep">
            <Sidebar workspace={workspace} />
          </Frame>
        </aside>

        {/* ----------------------------- Editor ----------------------------- */}
        <Frame label={workspace.activeName ?? "borrador.dscops"} className="flex min-h-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-2.5">
            <div className="flex items-center gap-3">
              <SamplePicker onChange={loadTemplate} />
              <SaveIndicator state={workspace.save} unavailable={workspace.unavailable} />
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs ${compiler.source.length >= MAX_SOURCE_LENGTH ? "text-fail" : "text-pencil"}`}>
                {compiler.source.length.toLocaleString("es")} / {MAX_SOURCE_LENGTH.toLocaleString("es")}
              </span>
              <History
                disabled={!workspace.active}
                load={workspace.listVersions}
                restore={workspace.restoreVersion}
              />
            </div>
          </div>

          <div className="min-h-0 flex-1">
            <Editor
              value={compiler.source}
              onChange={compiler.setSource}
              diagnostics={compiler.diagnostics}
              focus={focus}
            />
          </div>

          <div className="flex flex-col gap-3 border-t border-line-soft px-4 py-3">
            <TargetPicker targets={compiler.targets} selected={compiler.selected} onToggle={compiler.toggleTarget} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label
                className="inline-flex cursor-pointer items-center gap-2 text-xs text-pencil"
                title="Con la casilla activa, un error de seguridad (p. ej. un secreto en texto plano) impide generar archivos. Desactívala para generarlos igualmente y ver los hallazgos."
              >
                <input
                  type="checkbox"
                  checked={compiler.strict}
                  onChange={(e) => compiler.setStrict(e.target.checked)}
                  className="size-3.5 accent-brand"
                />
                Bloquear por errores de seguridad
              </label>
              <div className="flex shrink-0 gap-2">
                <Button onClick={() => void compiler.check()} disabled={compiler.busy} title="Ctrl + Shift + Enter">
                  <IconShield size={14} /> Validar
                </Button>
                <Button variant="primary" onClick={() => void run()} disabled={compiler.busy} title="Ctrl + Enter">
                  <IconPlay size={13} /> Compilar
                </Button>
              </div>
            </div>
          </div>
        </Frame>

        {/* --------------------------- Resultado ---------------------------- */}
        <Frame label="resultado" className="grid min-h-160 grid-rows-[auto_minmax(0,1fr)_minmax(0,1.15fr)] lg:min-h-0">
          <div>
            <Verdict compiler={compiler} />

            <AnimatePresence>
              {compiler.error && compiler.health !== "offline" && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mx-4 mb-3 flex items-start gap-2 rounded-md border border-fail/40 bg-fail/10 px-3 py-2 text-sm text-paper">
                    <IconError size={15} className="mt-0.5 shrink-0 text-fail" />
                    <span className="flex-1">{compiler.error}</span>
                    <button type="button" onClick={compiler.dismissError} aria-label="Cerrar" className="text-pencil hover:text-paper">
                      <IconX size={14} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Findings
            diagnostics={compiler.diagnostics}
            counts={compiler.counts}
            source={compiler.source}
            activeKey={activeKey}
            onSelect={selectFinding}
            pending={!compiler.hasResult && compiler.phase !== "failed"}
          />

          <div className="flex min-h-0 flex-col border-t border-line-soft">
            <SkippedTargets skipped={compiler.skipped} />
            <div className="min-h-0 flex-1">
              <Artifacts
                artifacts={compiler.artifacts}
                compiledOk={compiler.compiledOk}
                compiling={compiler.phase === "compiling"}
              />
            </div>
          </div>
        </Frame>
      </main>

      <footer className="hidden h-8 shrink-0 items-center px-5 text-[11px] text-pencil/70 lg:flex">
        Atajos: <Kbd>Ctrl</Kbd>&nbsp;+&nbsp;<Kbd>Enter</Kbd>&nbsp;compila,&nbsp;<Kbd>Ctrl</Kbd>&nbsp;+&nbsp;<Kbd>Shift</Kbd>
        &nbsp;+&nbsp;<Kbd>Enter</Kbd>&nbsp;valida. Haz clic en un hallazgo para ir a la línea.
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------------ */

function Header({
  compiler,
  workspace,
  onToggleDrawer,
}: {
  compiler: Compiler;
  workspace: ReturnType<typeof useWorkspace>;
  onToggleDrawer: () => void;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line-soft bg-ink/80 px-4 backdrop-blur-md sm:px-5">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onToggleDrawer}
          className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-paper lg:hidden"
        >
          <IconFolder size={13} /> Proyectos
        </button>
        <Logo />
        <span className="hidden h-5 w-px bg-line sm:block" />
        <h1 className="hidden text-sm text-pencil sm:block">Playground</h1>
      </div>
      <div className="flex items-center gap-4">
        {workspace.workspace && (
          <StorageBadge storage={workspace.workspace.storage} onSync={() => void workspace.syncStorage()} />
        )}
        <ApiStatus health={compiler.health} />
        <nav className="hidden items-center gap-1 text-sm md:flex">
          <Link href="/" className="rounded px-2.5 py-1.5 text-pencil hover:text-paper">Inicio</Link>
          <Link href="/documentacion" className="rounded px-2.5 py-1.5 text-pencil hover:text-paper">Documentación</Link>
          <a href="/docs" className="rounded px-2.5 py-1.5 text-pencil hover:text-paper">API</a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="GitHub" className="rounded p-1.5 text-pencil hover:text-paper">
            <IconGithub size={17} />
          </a>
        </nav>
      </div>
    </header>
  );
}

function SaveIndicator({ state, unavailable }: { state: SaveState; unavailable: boolean }) {
  if (unavailable) return <span className="text-xs text-amber">Borrador sin guardar</span>;
  const [text, tone] = {
    saved: ["Guardado", "text-pencil"],
    dirty: ["Cambios sin guardar…", "text-pencil"],
    saving: ["Guardando…", "text-pencil"],
    error: ["No se pudo guardar. Reintentando…", "text-amber"],
  }[state];
  return (
    <span role="status" className={`text-xs ${tone}`}>
      {state === "saved" && <IconCheck size={11} strokeWidth={3} className="mr-1 inline text-pass" />}
      {text}
    </span>
  );
}

function OfflineNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden border-b border-amber/30 bg-amber/[0.08]"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5 text-sm text-paper">
        <IconAlert size={14} className="shrink-0 text-amber" />
        <p className="min-w-0 flex-1">
          No tenemos conexión con el servicio. Puedes seguir escribiendo; validar y compilar volverán a funcionar
          cuando se restablezca.
          {/* Solo se ve al desarrollar: un visitante no tiene por qué saber cómo se arranca la API. */}
          {process.env.NODE_ENV !== "production" && (
            <span className="text-pencil"> (En local: <code className="font-mono text-brand">uv run dscops serve</code>)</span>
          )}
        </p>
        <Button onClick={onRetry} className="px-3 py-1 text-xs">
          <IconRefresh size={12} /> Reintentar
        </Button>
      </div>
    </motion.div>
  );
}

/** Frase grande que resume el resultado del último análisis. */
function Verdict({ compiler }: { compiler: Compiler }) {
  const { phase, verdict, counts, artifacts, compiledOk, skipped } = compiler;

  let tone: "busy" | "ok" | "warn" | "error" = "busy";
  let title = "Esperando código";
  let detail = "Escribe o abre un documento.";

  const skippedNames = skipped.map((s) => TARGET_INFO[s.target]?.label ?? s.target).join(", ");

  if (phase === "checking") {
    title = "Validando…";
    detail = "Sintaxis, semántica y reglas de seguridad.";
  } else if (phase === "compiling") {
    title = "Compilando…";
    detail = "Generando los archivos de cada destino.";
  } else if (phase === "failed") {
    tone = "error";
    title = "No pudimos analizar tu archivo";
    detail = "Revisa tu conexión e inténtalo de nuevo.";
  } else if (phase === "done" && skipped.length > 0) {
    tone = artifacts.length ? "warn" : "error";
    title = artifacts.length ? "Compilado parcialmente" : "No se generó ningún destino";
    detail = `Omitido: ${skippedNames}. Los motivos están en el panel de archivos.`;
  } else if (verdict === "errors") {
    tone = "error";
    title = counts.error === 1 ? "Hay 1 error que corregir" : `Hay ${counts.error} errores que corregir`;
    detail = "Mientras haya errores bloqueantes no se generan archivos.";
  } else if (verdict === "warnings") {
    tone = "warn";
    title = compiledOk ? "Compilado con observaciones" : "Válido, con observaciones";
    detail = compiledOk ? `${artifacts.length} archivo(s) generado(s). Revisa los avisos.` : "Se puede compilar. Revisa los avisos.";
  } else if (verdict === "ok") {
    tone = "ok";
    title = compiledOk ? "Compilado sin hallazgos" : "Todo en orden";
    detail = compiledOk ? `${artifacts.length} archivo(s) generado(s).` : "Listo para compilar.";
  }

  const ICON = {
    busy: <span className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" />,
    ok: <IconCheck size={16} strokeWidth={3} className="text-pass" />,
    warn: <IconAlert size={16} className="text-amber" />,
    error: <IconError size={16} className="text-fail" />,
  }[tone];

  const RING = { busy: "border-line", ok: "border-pass/50 bg-pass/10", warn: "border-amber/50 bg-amber/10", error: "border-fail/50 bg-fail/10" }[tone];

  return (
    <div className="flex items-center gap-3 px-4 pb-3 pt-5">
      <AnimatePresence mode="wait">
        <motion.span
          key={tone}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.6, opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 22 }}
          className={`grid size-9 shrink-0 place-items-center rounded-full border ${RING}`}
        >
          {ICON}
        </motion.span>
      </AnimatePresence>
      <div className="min-w-0" aria-live="polite">
        <AnimatePresence mode="wait">
          <motion.p
            key={title}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="text-lg font-semibold leading-tight tracking-tight"
          >
            {title}
          </motion.p>
        </AnimatePresence>
        <p className="text-sm text-pencil">{detail}</p>
      </div>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-ink-deep px-1 py-px font-mono text-[10px] text-pencil">{children}</kbd>;
}
