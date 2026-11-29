/**
 * Contenido de la página /lenguaje. Fuente: docs/language.md, docs/rules.md y el código de
 * src/dscops/{frontend,semantic,analysis,backends}. Si cambias una regla allí, cámbiala aquí.
 */
import type { Severity } from "./types";

export interface Ref {
  label: string;
  url: string;
}

export interface RuleDetail {
  code: string;
  why: string;
  bad: string;
  good: string;
  refs: Ref[];
}

const CWE = (n: number, title: string): Ref => ({
  label: `CWE-${n}: ${title}`,
  url: `https://cwe.mitre.org/data/definitions/${n}.html`,
});
const OWASP_MISCONFIG: Ref = {
  label: "OWASP Top 10 · A05 Security Misconfiguration",
  url: "https://owasp.org/Top10/A05_2021-Security_Misconfiguration/",
};
const K8S_PSS: Ref = {
  label: "Kubernetes · Pod Security Standards",
  url: "https://kubernetes.io/docs/concepts/security/pod-security-standards/",
};

export const RULE_DETAILS: RuleDetail[] = [
  {
    code: "SEC001",
    why: "Un valor literal en el archivo acaba en el repositorio, en los artefactos generados y en los registros del CI. Una referencia secret() mantiene el valor fuera: el compilador nunca lo conoce.",
    bad: 'env: { DB_PASSWORD: "admin123" }',
    good: 'env: { DB_PASSWORD: secret("db_password") }',
    refs: [CWE(798, "Use of Hard-coded Credentials")],
  },
  {
    code: "SEC002",
    why: "Una imagen sin versión o con :latest cambia sin avisar: el mismo archivo produce despliegues distintos y no puedes reproducir ni auditar lo que corre. Un digest (@sha256:…) cuenta como fijado.",
    bad: 'image: "python:latest"',
    good: 'image: "python:3.12-slim"',
    refs: [{ label: "Docker · Build best practices", url: "https://docs.docker.com/build/building/best-practices/" }],
  },
  {
    code: "SEC003",
    why: "Una base de datos accesible desde internet multiplica la superficie de ataque. Debe vivir en la red privada y ser alcanzada por los servicios que la necesitan.",
    bad: "database main { engine: postgres expose: public }",
    good: "database main { engine: postgres expose: private }",
    refs: [OWASP_MISCONFIG],
  },
  {
    code: "SEC004",
    why: "Publicar sin puerto no expone nada útil, y los puertos de administración o de bases de datos (22, 3306, 5432, 6379, 27017) no deberían estar abiertos al exterior. Es un aviso: a veces es intencional.",
    bad: 'service admin { image: "x:1" port: 22 expose: public }',
    good: 'service api { image: "x:1" port: 8000 expose: public }',
    refs: [OWASP_MISCONFIG],
  },
  {
    code: "SEC005",
    why: "Con una sola réplica, cualquier reinicio o despliegue deja el servicio caído. Es una recomendación de disponibilidad, no un fallo de seguridad.",
    bad: 'service api { image: "x:1" expose: public }',
    good: 'service api { image: "x:1" replicas: 3 expose: public }',
    refs: [{ label: "Kubernetes · Deployments", url: "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/" }],
  },
  {
    code: "SEC006",
    why: "Si el proceso es root y el contenedor se compromete, el atacante parte con privilegios máximos. Compose usa 10001:10001 por defecto y Kubernetes fija runAsNonRoot; el aviso es para que la imagen tenga de verdad ese usuario.",
    bad: 'service api { image: "x:1" }',
    good: 'service api { image: "x:1" user: "10001:10001" }',
    refs: [K8S_PSS],
  },
  {
    code: "SEC007",
    why: "Sin límites, un servicio con un fallo (o un ataque) puede consumir toda la CPU o memoria del nodo y arrastrar a los demás. Se traduce a deploy.resources.limits en Compose y resources.limits en Kubernetes.",
    bad: 'service api { image: "x:1" }',
    good: 'service api { image: "x:1" resources: { cpu: "500m", memory: "512Mi" } }',
    refs: [{ label: "Kubernetes · Resource management", url: "https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/" }],
  },
  {
    code: "SEC008",
    why: "Un link a algo que no existe suele ser un error de escritura y deja una dependencia sin comprobar. Se detecta en la fase semántica porque necesita la tabla de símbolos.",
    bad: 'service api { image: "x:1" }\napi -> ghost',
    good: 'service api { image: "x:1" }\ndatabase ghost { engine: redis }\napi -> ghost',
    refs: [],
  },
  {
    code: "SEC009",
    why: "Dos recursos con el mismo nombre son ambiguos en cualquier destino. El modelo conserva el primero y reporta el segundo.",
    bad: 'service api { image: "x:1" }\ndatabase api { engine: postgres }',
    good: 'service api { image: "x:1" }\ndatabase main { engine: postgres }',
    refs: [],
  },
  {
    code: "SEC010",
    why: "Los modos de depuración exponen trazas, variables y a veces consolas interactivas. Se evalúa DEBUG con true, 1, yes u on como literal en un servicio público; si es un secreto no se evalúa.",
    bad: 'service api { image: "x:1" expose: public env: { DEBUG: true } }',
    good: 'service api { image: "x:1" expose: public env: { DEBUG: false } }',
    refs: [CWE(489, "Active Debug Code"), OWASP_MISCONFIG],
  },
];

/* ----------------------------- diagnósticos ----------------------------- */

export type Blocks = "todo" | "seguridad" | "destino" | "nunca";

export interface DiagnosticInfo {
  code: string;
  stage: string;
  severity: Severity;
  blocks: Blocks;
  meaning: string;
}

export const BLOCKS_LABEL: Record<Blocks, string> = {
  todo: "Todos los destinos",
  seguridad: "Todos, salvo en modo no estricto",
  destino: "Solo ese destino",
  nunca: "Nada",
};

export const DIAGNOSTICS: DiagnosticInfo[] = [
  { code: "SYN001", stage: "Sintaxis", severity: "error", blocks: "todo", meaning: "Carácter o token inesperado, o archivo incompleto." },
  { code: "SYN002", stage: "Sintaxis", severity: "error", blocks: "todo", meaning: "Número de más de 9 dígitos o anidamiento demasiado profundo." },
  { code: "SEM001", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Falta una propiedad obligatoria (image o engine)." },
  { code: "SEM002", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Tipo o rango inválido (por ejemplo un puerto fuera de 1–65535)." },
  { code: "SEM003", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Propiedad, variable de entorno o límite duplicado." },
  { code: "SEM004", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Propiedad o límite desconocido." },
  { code: "SEM005", stage: "Semántica", severity: "error", blocks: "todo", meaning: 'Llamada inválida: solo secret("nombre") existe.' },
  { code: "SEM006", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Un recurso depende de sí mismo (a -> a)." },
  { code: "SEC001", stage: "Seguridad", severity: "error", blocks: "seguridad", meaning: "Secreto hardcodeado." },
  { code: "SEC003", stage: "Seguridad", severity: "error", blocks: "seguridad", meaning: "Base de datos pública." },
  { code: "SEC002", stage: "Seguridad", severity: "warning", blocks: "nunca", meaning: "Imagen sin versión o :latest." },
  { code: "SEC004", stage: "Seguridad", severity: "warning", blocks: "nunca", meaning: "Puerto público sin puerto o sensible." },
  { code: "SEC006", stage: "Seguridad", severity: "warning", blocks: "nunca", meaning: "Contenedor root o sin user." },
  { code: "SEC010", stage: "Seguridad", severity: "warning", blocks: "nunca", meaning: "DEBUG activo en un servicio público." },
  { code: "SEC005", stage: "Seguridad", severity: "info", blocks: "nunca", meaning: "Servicio público con una sola réplica." },
  { code: "SEC007", stage: "Seguridad", severity: "info", blocks: "nunca", meaning: "Faltan límites de CPU o memoria." },
  { code: "SEC008", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Link a un recurso inexistente." },
  { code: "SEC009", stage: "Semántica", severity: "error", blocks: "todo", meaning: "Recurso duplicado." },
  { code: "K8S001", stage: "Destino · Kubernetes", severity: "error", blocks: "destino", meaning: "El nombre no es una etiqueta DNS válida (minúsculas, dígitos y '-', empieza con letra, máx. 55)." },
  { code: "CMP001", stage: "Destino · Compose", severity: "error", blocks: "destino", meaning: "Dos recursos publican el mismo puerto del host." },
  { code: "TF001", stage: "Destino · Terraform", severity: "error", blocks: "destino", meaning: "Dos nombres generan el mismo recurso (Terraform los pasa a minúsculas)." },
  { code: "TF002", stage: "Destino · Terraform", severity: "error", blocks: "destino", meaning: "El nombre empieza por '_' y Docker no lo acepta." },
  { code: "CFG001", stage: "Petición", severity: "error", blocks: "todo", meaning: "No se pidió ningún destino." },
  { code: "CFG002", stage: "Petición", severity: "error", blocks: "todo", meaning: "Destino desconocido." },
  { code: "CFG003", stage: "Petición", severity: "error", blocks: "todo", meaning: "El archivo supera 100 000 caracteres." },
  { code: "GEN001", stage: "Generación", severity: "error", blocks: "destino", meaning: "Falló el generador de un destino (error interno)." },
  { code: "GEN002", stage: "Generación", severity: "error", blocks: "todo", meaning: "El archivo no declara servicios ni bases de datos." },
];

/* ------------------------- tablas de propiedades ------------------------- */

export interface PropRow {
  name: string;
  required: string;
  rule: string;
  fallback: string;
}

export const SERVICE_PROPS: PropRow[] = [
  { name: "image", required: "sí", rule: "texto no vacío", fallback: "—" },
  { name: "port", required: "no", rule: "entero 1–65535", fallback: "sin puerto" },
  { name: "replicas", required: "no", rule: "entero 1–1000", fallback: "1" },
  { name: "env", required: "no", rule: "objeto de escalares o secret(…)", fallback: "{}" },
  { name: "expose", required: "no", rule: "public · private · true · false", fallback: "private" },
  { name: "user", required: "no", rule: "texto no vacío", fallback: "10001:10001 en Compose y Kubernetes" },
  { name: "resources", required: "no", rule: "objeto con cpu y/o memory", fallback: "sin límites" },
  { name: "command", required: "no", rule: "texto no vacío (se ejecuta con sh -c)", fallback: "el de la imagen" },
];

export const DATABASE_PROPS: PropRow[] = [
  { name: "engine", required: "sí", rule: "identificador no vacío", fallback: "—" },
  { name: "version", required: "no", rule: "texto o número", fallback: "versión estable del engine" },
  { name: "size", required: "no", rule: 'texto, p. ej. "20GB"', fallback: "1Gi" },
  { name: "expose", required: "no", rule: "public · private", fallback: "private" },
  { name: "port", required: "no", rule: "entero 1–65535", fallback: "puerto del engine" },
];

export const ENGINES: { engine: string; image: string; port: number }[] = [
  { engine: "postgres / postgresql", image: "postgres", port: 5432 },
  { engine: "mysql", image: "mysql", port: 3306 },
  { engine: "mariadb", image: "mariadb", port: 3306 },
  { engine: "mongodb / mongo", image: "mongo", port: 27017 },
  { engine: "redis", image: "redis", port: 6379 },
];

export const GRAMMAR = `start:     statement*
statement: service | database | link
service:   "service" NAME "{" property* "}"
database:  "database" NAME "{" property* "}"
link:      NAME "->" NAME
property:  NAME ":" value
value:     STRING | NUMBER | BOOL | call | object | NAME
call:      NAME "(" [value ("," value)*] ")"
object:    "{" [pair ("," pair)*] "}"
pair:      NAME ":" value

NAME   = [a-zA-Z_][a-zA-Z0-9_]*
STRING = "…" sin comillas ni saltos de línea dentro
NUMBER = [0-9]+   (hasta 9 dígitos)
COMMENT: # hasta el final de la línea`;

export const LIMITS: { what: string; value: string; why: string }[] = [
  { what: "Tamaño del archivo", value: "100 000 caracteres", why: "El análisis es lineal, pero la API es pública: el límite acota el coste de cada petición." },
  { what: "Números", value: "9 dígitos", why: "Puertos, réplicas y tamaños caben de sobra; evita enteros gigantes." },
  { what: "Anidamiento", value: "unos 200 niveles de {} o ()", why: "El árbol se recorre de forma recursiva; más profundidad se rechaza con SYN002 en lugar de fallar." },
  { what: "Destinos por petición", value: "16", why: "Cota de la petición, mucho más que los 4 que existen." },
  { what: "Proyectos por workspace", value: "20", why: "El almacenamiento no tiene cuentas; los límites evitan que una sola persona llene la memoria." },
  { what: "Documentos por proyecto", value: "30", why: "Igual que el anterior." },
  { what: "Versiones por documento", value: "20", why: "El historial conserva las más recientes." },
  { what: "Datos por workspace", value: "2 000 000 caracteres", why: "Suma documentos y versiones." },
];

export const TARGET_NOTES: { target: string; limits: string[] }[] = [
  {
    target: "Docker Compose",
    limits: [
      "CMP001: dos recursos públicos no pueden publicar el mismo puerto del host (las réplicas ocupan un rango consecutivo).",
      "El carácter $ se escapa a $$ en variables y command para que Compose no lo interpole.",
    ],
  },
  {
    target: "Kubernetes",
    limits: [
      "K8S001: los nombres deben ser etiquetas DNS (RFC 1123): minúsculas, dígitos y '-', empezar con letra. El Secret añade '-secrets', así que el límite práctico es 55 caracteres.",
      "Un nombre como Mi_API es válido en el lenguaje, en Compose y en Terraform, pero no aquí.",
    ],
  },
  {
    target: "Terraform",
    limits: [
      "TF001: Api y api generan el mismo recurso de Terraform.",
      "TF002: Docker no acepta nombres de contenedor que empiecen por '_'.",
    ],
  },
  {
    target: "GitHub Actions",
    limits: [
      "Hoy el workflow no incorpora nombres ni secretos del modelo, así que ningún dato del archivo puede romperlo. Cuando use identificadores de trabajo (deben empezar por letra o '_' y contener solo letras, dígitos, '-' o '_') se añadirán aquí sus comprobaciones.",
    ],
  },
];
