/** One cookie from a raw `Cookie` header (no cookie-parser dependency), or null. */
export function readCookie(
  header: string | undefined,
  name: string,
): string | null {
  if (!header) return null;
  const prefix = `${name}=`;
  const part = header
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(prefix));
  return part?.substring(prefix.length) || null;
}
