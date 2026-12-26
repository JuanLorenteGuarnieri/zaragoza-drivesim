/** Identificador único: UUID si el navegador lo ofrece; si no, marca de tiempo + aleatorio. */
export function newId(prefix: string): string {
  const c = globalThis.crypto as { randomUUID?: () => string } | undefined;
  return `${prefix}-${c?.randomUUID !== undefined ? c.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`}`;
}
