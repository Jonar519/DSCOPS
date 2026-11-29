import type { Metadata } from "next";
import { Footer } from "@/components/site/Footer";
import { Nav } from "@/components/site/Nav";
import { Code } from "@/components/ui/Code";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RULES } from "@/lib/catalog";
import {
  API_CURL, API_ENDPOINTS, API_RESPONSE, BLOCKS_LABEL, CLI, CLI_EXIT, DATABASE_PROPS, DIAGNOSTICS, ENGINES,
  EXAMPLES, GRAMMAR, LIMITS, MAPPING, QUICKSTART, RULE_DETAILS, SECRETS_NOTE, SERVICE_PROPS, TARGET_NOTES,
  type PropRow,
} from "@/lib/reference";

export const metadata: Metadata = {
  title: "Documentación",
  description:
    "Documentación de DSCOPS: inicio rápido, lenguaje, reglas de seguridad, destinos, CLI, API y ejemplos.",
};

const TOC = [
  ["inicio", "Inicio rápido"],
  ["principios", "Principios"],
  ["sintaxis", "Sintaxis"],
  ["service", "service"],
  ["database", "database"],
  ["valores", "env, secret y resources"],
  ["links", "Dependencias"],
  ["limites", "Límites"],
  ["reglas", "Reglas de seguridad"],
  ["bloqueo", "Qué bloquea"],
  ["destinos", "Destinos"],
  ["cli", "Línea de comandos"],
  ["api", "API"],
  ["ejemplos", "Ejemplos"],
] as const;

const EXAMPLE = `service api {
  image: "python:3.12-slim"
  port: 8000
  replicas: 3
  env: { DB_URL: secret("db_url"), DEBUG: false }
  expose: public
  user: "10001:10001"
  resources: { cpu: "500m", memory: "512Mi" }
}

database main { engine: postgres version: "16" size: "20GB" }

api -> main`;

export default function LanguagePage() {
  return (
    <>
      <Nav />
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav aria-label="En esta página" className="sticky top-24 text-sm">
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-pencil">En esta página</p>
            <ul className="space-y-1.5 border-l border-line-soft">
              {TOC.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="-ml-px block border-l border-transparent pl-3 text-pencil hover:border-amber hover:text-paper">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <article className="min-w-0 space-y-16">
          <header>
            <p className="font-mono text-sm text-amber">referencia</p>
            <h1 className="mt-2 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Documentación</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-pencil">
              Cómo usar DSCOPS, qué acepta el lenguaje, qué comprueba cada regla y qué se genera en cada destino.
              Sigue el código del compilador: si algo aquí no coincide con el playground, es un fallo de esta página.
            </p>
          </header>

          <Block id="inicio" title="Inicio rápido">
            <p className="text-pencil">
              Escribes un archivo <code className="font-mono text-paper">.dscops</code>, DSCOPS lo valida y genera los archivos de
              despliegue. Sin instalar nada puedes probarlo en el{" "}
              <a href="/playground" className="text-sky underline-offset-2 hover:underline">playground</a>: abre un proyecto,
              pulsa <b className="text-paper">Validar</b> y luego <b className="text-paper">Compilar</b>.
            </p>
            <Frame><Code source={QUICKSTART} language="plain" showLineNumbers={false} /></Frame>
            <p className="text-sm text-pencil">
              Cada hallazgo del playground tiene un enlace «Documentación» que te trae a su explicación.
            </p>
          </Block>

          <Block id="principios" title="Principios">
            <ul className="list-disc space-y-2 pl-5 text-pencil marker:text-amber">
              <li><b className="text-paper">Describe, no programa.</b> No hay condicionales, bucles, funciones ni aritmética. Un archivo se lee de arriba abajo y su orden no importa.</li>
              <li><b className="text-paper">Un modelo, varios destinos.</b> El archivo se traduce a un modelo neutral y de ahí a Compose, Kubernetes, GitHub Actions y Terraform.</li>
              <li><b className="text-paper">Seguro por defecto, sin bloquear de más.</b> Los errores de sintaxis y semántica detienen todo (no hay modelo válido). Los problemas propios de un destino omiten solo ese destino. Los errores de seguridad bloquean salvo que desactives el modo estricto.</li>
              <li><b className="text-paper">Los secretos no se leen.</b> <code className="font-mono text-paper">secret(&quot;x&quot;)</code> es una referencia: el compilador nunca resuelve ni escribe el valor.</li>
            </ul>
            <Frame><Code source={EXAMPLE} language="dscops" /></Frame>
          </Block>

          <Block id="sintaxis" title="Sintaxis">
            <p className="text-pencil">
              Un archivo <code className="font-mono text-paper">.dscops</code> es una secuencia de declaraciones. Los comentarios empiezan con{" "}
              <code className="font-mono text-paper">#</code>. Un BOM UTF-8 al inicio se ignora.
            </p>
            <Frame><Code source={GRAMMAR} language="plain" showLineNumbers={false} /></Frame>
            <Table
              head={["Tipo", "Ejemplos", "Se usa para"]}
              rows={[
                ["texto", '"python:3.12-slim"', "imagen, versión, tamaño, comando, usuario"],
                ["número", "8000", "puerto, réplicas"],
                ["booleano", "true · false", "valores de entorno"],
                ["nombre", "postgres · public", "engine, expose, valores de entorno"],
                ["llamada", 'secret("db_url")', "referencia a un secreto"],
                ["objeto", '{ cpu: "500m" }', "env y resources"],
              ]}
            />
            <p className="text-sm text-pencil">
              No hay secuencias de escape: un texto no puede contener comillas dobles ni saltos de línea.
            </p>
          </Block>

          <Block id="service" title="service">
            <p className="text-pencil">Una carga de trabajo: un contenedor, con réplicas opcionales.</p>
            <PropTable rows={SERVICE_PROPS} />
            <p className="text-sm text-pencil">Propiedades desconocidas (SEM004) o repetidas (SEM003) son errores.</p>
          </Block>

          <Block id="database" title="database">
            <p className="text-pencil">Un almacén con volumen persistente y contraseña generada como secreto.</p>
            <PropTable rows={DATABASE_PROPS} />
            <Table
              head={["Engine", "Imagen", "Puerto"]}
              rows={ENGINES.map((e) => [e.engine, e.image, String(e.port)])}
            />
            <p className="text-sm text-pencil">Un engine desconocido usa <code className="font-mono text-paper">engine:version</code> como imagen y el puerto 5432.</p>
          </Block>

          <Block id="valores" title="env, secret y resources">
            <Frame>
              <Code
                language="dscops"
                source={`env: { DB_URL: secret("db_url"), DEBUG: false, WORKERS: 4 }\nresources: { cpu: "500m", memory: "512Mi" }`}
              />
            </Frame>
            <ul className="list-disc space-y-2 pl-5 text-pencil marker:text-amber">
              <li>Los escalares de <code className="font-mono text-paper">env</code> pasan a texto (<code className="font-mono text-paper">false</code> → <code className="font-mono text-paper">&quot;false&quot;</code>).</li>
              <li><code className="font-mono text-paper">secret(&quot;nombre&quot;)</code> pasa a una variable de Compose o Terraform y a un Secret de Kubernetes. Es la única función que existe.</li>
              <li>CPU en milicores (<code className="font-mono text-paper">500m</code>) o decimal (<code className="font-mono text-paper">0.5</code>); memoria con sufijo (<code className="font-mono text-paper">512Mi</code>) o número.</li>
            </ul>
          </Block>

          <Block id="links" title="Dependencias">
            <Frame><Code source={"api -> main\nworker -> main"} language="dscops" /></Frame>
            <p className="text-pencil">
              <code className="font-mono text-paper">a -&gt; b</code> significa «a depende de b». Genera <code className="font-mono text-paper">depends_on</code> en Compose y Terraform.
              Los extremos deben existir (SEC008) y no pueden ser el mismo recurso (SEM006).
            </p>
          </Block>

          <Block id="limites" title="Límites">
            <Table head={["Qué", "Valor", "Por qué"]} rows={LIMITS.map((l) => [l.what, l.value, l.why])} />
          </Block>

          <Block id="reglas" title="Reglas de seguridad">
            <p className="text-pencil">
              Se ejecutan sobre el modelo, no sobre el texto: ven el mismo resultado sin importar cómo escribas el archivo.
              Cada regla vive en su propio archivo de <code className="font-mono text-paper">src/dscops/analysis/rules/</code>; SEC008 y SEC009 están en la fase semántica.
            </p>
            <div className="space-y-5">
              {RULE_DETAILS.map((detail) => {
                const rule = RULES.find((r) => r.code === detail.code);
                if (!rule) return null;
                return (
                  <section key={detail.code} id={detail.code.toLowerCase()} className="scroll-mt-24 rounded-lg border border-line bg-ink-deep/70 p-5 target:border-amber">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-sm text-paper">{detail.code}</span>
                      <SeverityBadge severity={rule.severity} />
                      <h3 className="text-lg font-semibold">{rule.title}</h3>
                    </div>
                    <p className="mt-2 text-sm text-pencil">Detecta: {rule.detects}</p>
                    <p className="mt-3 leading-relaxed text-pencil">{detail.why}</p>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <Example tone="bad" source={detail.bad} />
                      <Example tone="good" source={detail.good} />
                    </div>
                    {detail.refs.length > 0 && (
                      <p className="mt-4 text-sm text-pencil">
                        Más información:{" "}
                        {detail.refs.map((ref, i) => (
                          <span key={ref.url}>
                            {i > 0 && " · "}
                            <a href={ref.url} target="_blank" rel="noreferrer" className="text-sky underline-offset-2 hover:underline">
                              {ref.label}
                            </a>
                          </span>
                        ))}
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          </Block>

          <Block id="bloqueo" title="Qué bloquea la compilación">
            <ul className="list-disc space-y-2 pl-5 text-pencil marker:text-amber">
              <li><b className="text-paper">Sintaxis, semántica y petición:</b> siempre bloquean todos los destinos, porque no hay un modelo válido del que generar.</li>
              <li><b className="text-paper">Errores de reglas de seguridad</b> (SEC001, SEC003): bloquean por defecto. Con <code className="font-mono text-paper">strict: false</code> (casilla del playground, <code className="font-mono text-paper">--no-strict</code> en el CLI) se informan y se genera igualmente. Es una decisión consciente de quien compila.</li>
              <li><b className="text-paper">Problemas de un destino:</b> omiten solo ese destino. Los demás se generan y la respuesta lista cuál se omitió y por qué.</li>
              <li><b className="text-paper">Advertencias y avisos:</b> nunca bloquean. En el CLI, <code className="font-mono text-paper">check --strict</code> los convierte en fallo para un CI.</li>
            </ul>
            <Table
              head={["Código", "Etapa", "Severidad", "Bloquea", "Significado"]}
              rows={DIAGNOSTICS.map((d) => [d.code, d.stage, d.severity, BLOCKS_LABEL[d.blocks], d.meaning])}
              mono={0}
              rowId={(row) => `diag-${row[0].toLowerCase()}`}
            />
          </Block>

          <Block id="destinos" title="Destinos: qué se genera">
            <p className="text-pencil">
              Cada construcción del lenguaje se traduce así. Si algo no se traduce a un destino, el valor se acepta
              y se ignora ahí; hoy solo ocurre con los enlaces en Kubernetes.
            </p>
            <Table head={["Lenguaje", "Compose", "Kubernetes", "Terraform"]} rows={MAPPING} mono={0} />
            <p className="text-pencil">
              GitHub Actions genera <code className="font-mono text-paper">.github/workflows/dscops.yml</code>, un
              workflow que instala DSCOPS, valida tus archivos y construye los artefactos. No depende del contenido del modelo.
            </p>
            <h3 className="pt-2 text-lg font-semibold">Los secretos se crean al desplegar</h3>
            <Frame><Code source={SECRETS_NOTE} language="plain" showLineNumbers={false} /></Frame>
            <h3 className="pt-2 text-lg font-semibold">Restricciones de cada destino</h3>
            <p className="text-pencil">
              Cada destino conoce sus propias reglas de nombres y puertos. Que algo no sea válido en uno no lo hace inválido en el lenguaje: solo se omite ese destino.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {TARGET_NOTES.map((note) => (
                <section key={note.target} className="rounded-lg border border-line bg-ink-deep/70 p-5">
                  <h3 className="font-semibold">{note.target}</h3>
                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-pencil marker:text-amber">
                    {note.limits.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </Block>

          <Block id="cli" title="Línea de comandos">
            <div className="overflow-x-auto rounded-lg border border-line bg-ink-deep/70">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <tbody>
                  {CLI.map((c) => (
                    <tr key={c.cmd} className="border-b border-line-soft last:border-0">
                      <td className="px-4 py-2.5 align-top font-mono text-[13px] text-paper">{c.cmd}</td>
                      <td className="px-4 py-2.5 align-top text-pencil">{c.what}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-pencil marker:text-amber">
              {CLI_EXIT.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Block>

          <Block id="api" title="API">
            <p className="text-pencil">
              El playground usa esta misma API. La referencia interactiva (OpenAPI) está en{" "}
              <a href="/docs" className="text-sky underline-offset-2 hover:underline">/docs</a>. Los errores del usuario
              devuelven HTTP 200 con <code className="font-mono text-paper">ok: false</code>; un cuerpo mal formado, 422.
            </p>
            <Table head={["Ruta", "Qué hace"]} rows={API_ENDPOINTS} mono={0} />
            <Frame><Code source={API_CURL} language="plain" showLineNumbers={false} /></Frame>
            <Frame><Code source={API_RESPONSE} language="plain" showLineNumbers={false} /></Frame>
          </Block>

          <Block id="ejemplos" title="Ejemplos">
            <div className="space-y-5">
              {EXAMPLES.map((ex) => (
                <section key={ex.title} className="rounded-lg border border-line bg-ink-deep/70 p-5">
                  <h3 className="font-semibold">{ex.title}</h3>
                  <p className="mt-1 text-sm text-pencil">{ex.text}</p>
                  <div className="mt-3 overflow-x-auto">
                    <Code source={ex.source} language="dscops" showLineNumbers={false} />
                  </div>
                </section>
              ))}
            </div>
          </Block>
        </article>
      </div>
      <Footer />
    </>
  );
}

/* ------------------------------ piezas locales ------------------------------ */

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-5">
      <h2 className="border-b border-line-soft pb-3 text-2xl font-semibold tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border border-line bg-ink-deep/80 p-4">{children}</div>;
}

function Example({ tone, source }: { tone: "bad" | "good"; source: string }) {
  return (
    <div className={`rounded-md border p-3 ${tone === "bad" ? "border-fail/30" : "border-pass/30"}`}>
      <p className={`mb-1.5 text-xs font-medium ${tone === "bad" ? "text-fail" : "text-pass"}`}>
        {tone === "bad" ? "Mal" : "Bien"}
      </p>
      <div className="overflow-x-auto">
        <Code source={source} language="dscops" showLineNumbers={false} />
      </div>
    </div>
  );
}

function PropTable({ rows }: { rows: PropRow[] }) {
  return (
    <Table
      head={["Propiedad", "Obligatoria", "Valor válido", "Si falta"]}
      rows={rows.map((r) => [r.name, r.required, r.rule, r.fallback])}
      mono={0}
    />
  );
}

function Table({
  head,
  rows,
  mono,
  rowId,
}: {
  head: string[];
  rows: string[][];
  mono?: number;
  rowId?: (row: string[]) => string;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-ink-deep/70">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <thead className="border-b border-line text-pencil">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.join("|")} id={rowId?.(row)} className="scroll-mt-24 border-b border-line-soft target:bg-amber/10 last:border-0">
              {row.map((cell, i) => (
                <td key={i} className={`px-4 py-2.5 align-top ${i === mono ? "font-mono text-paper" : "text-pencil"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
