/** Pewarna sintaks JSON satu baris untuk blok kode Docs. Tanpa pustaka: JSON hasil JSON.stringify sudah teratur. */
export type TokKind = 'key' | 'string' | 'literal' | 'punct' | 'plain'
export interface Tok { kind: TokKind; text: string }

const RE = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],:])|(\s+)|([^\s"{}[\],:]+)/g

export function tokenizeJsonLine(line: string): Tok[] {
  const out: Tok[] = []
  for (const m of line.matchAll(RE)) {
    if (m[1] !== undefined) {
      if (m[2] !== undefined) {
        out.push({ kind: 'key', text: m[1] })
        out.push({ kind: 'punct', text: m[2] })
      } else out.push({ kind: 'string', text: m[1] })
    } else if (m[3] !== undefined || m[4] !== undefined) out.push({ kind: 'literal', text: m[0] })
    else if (m[5] !== undefined) out.push({ kind: 'punct', text: m[0] })
    else out.push({ kind: 'plain', text: m[0] })
  }
  return out
}

export const KIND_COLOR: Record<TokKind, string> = {
  key: 'code.key',
  string: 'code.string',
  literal: 'code.literal',
  punct: 'code.punct',
  plain: 'fg.default',
}
