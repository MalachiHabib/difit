/** Reads a string field from a request's JSON, without the space around it. If it isn't there, returns null. */
export function readText(body: unknown, key: string): string | null {
  const value: unknown =
    body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : null;
  return typeof value === 'string' ? value.trim() : null;
}
