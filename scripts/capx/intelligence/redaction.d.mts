export interface KnownRedaction {
  category: string
  start: number
  end: number
}

export function redactKnownPatterns(text: string): {
  sourceText: string
  redactions: KnownRedaction[]
}
