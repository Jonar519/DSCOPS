import type { Metadata } from "next";
import { Footer } from "@/components/site/Footer";
import { Nav } from "@/components/site/Nav";
import { Code } from "@/components/ui/Code";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { RULES } from "@/lib/catalog";
import {
  BLOCKS_LABEL, DATABASE_PROPS, DIAGNOSTICS, ENGINES, GRAMMAR, LIMITS, RULE_DETAILS, SERVICE_PROPS,
  TARGET_NOTES, type PropRow,
} from "@/lib/reference";

export const metadata: Metadata = {
  title: "Lenguaje y reglas",
  description:
    "Referencia del lenguaje DSCOPS: sintaxis, propiedades, reglas de seguridad, qué bloquea la compilación y restricciones de cada destino.",
};

const TOC = [
  ["principios", "Principios"],
  ["sintaxis", "Sintaxis"],
  ["service", "service"],
  ["database", "database"],
  ["valores", "env, secret y resources"],
  ["links", "Dependencias"],
  ["limites", "Límites"],
  ["reglas", "Reglas de seguridad"],
  ["bloqueo", "Qué bloquea"],
  ["destinos", "Restricciones por destino"],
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
            <h1 className="mt-2 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Lenguaje y reglas</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-pencil">
              Todo lo que DSCOPS acepta, rechaza y avisa, y por qué. Esta página sigue el código del compilador:
              si algo aquí no coincide con lo que ves en el playground, es un fallo de la página.
            </p>
          </header>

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
                  <section key={detail.code} id={detail.code.toLowerCase()} className="scroll-mt-24 rounded-lg border border-line bg-ink-deep/70 p-5">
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
            />
          </Block>

          <Block id="destinos" title="Restricciones por destino">
            <p className="text-pencil">
              Cada destino conoce sus propias reglas de nombres y puertos. Que algo no sea válido en uno no lo hace inválido en el lenguaje.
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

function Table({ head, rows, mono }: { head: string[]; rows: string[][]; mono?: number }) {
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
            <tr key={row.join("|")} className="border-b border-line-soft last:border-0">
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
