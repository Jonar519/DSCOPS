/**
 * Identificador del workspace de este navegador.
 *
 * No es una cuenta: es un valor aleatorio que la API usa para separar los datos de cada
 * visitante. Quien lo conozca puede leer ese workspace, así que nunca se muestra ni se comparte.
 */
const KEY = "dscops:workspace";

let memo: string | null = null;

export function getWorkspaceId(): string {
  if (memo) return memo;
  try {
    memo = localStorage.getItem(KEY);
  } catch {
    // Modo privado o almacenamiento bloqueado: el id vive solo mientras dure la pestaña.
  }
  if (!memo || !/^[A-Za-z0-9_-]{22,64}$/.test(memo)) {
    memo = crypto.randomUUID().replaceAll("-", "");
    try {
      localStorage.setItem(KEY, memo);
    } catch {
      /* sin persistencia */
    }
  }
  return memo;
}
