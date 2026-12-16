// Sentences are joined in one place so none of them runs on into the next.

/** A part without trailing spaces, full stops, commas, semicolons or colons. */
export const tidy = (s: string) => s.trim().replace(/[\s.,;:]+$/, '')

/** Sentences joined with ". " and ended with one full stop. Empty and missing parts are skipped. */
export function joinParts(parts: ReadonlyArray<string | null | undefined | false>): string {
  const clean = parts.filter((p): p is string => typeof p === 'string').map(tidy).filter(Boolean)
  return clean.length ? `${clean.join('. ')}.` : ''
}
