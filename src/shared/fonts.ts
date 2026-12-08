export function fontFaces(sans: string, semibold: string, serif: string, mono: string): string {
  return `@font-face{font-family:PlexSans;src:url('${sans}') format('woff2');font-weight:400}@font-face{font-family:PlexSans;src:url('${semibold}') format('woff2');font-weight:600}@font-face{font-family:PlexSerif;src:url('${serif}') format('woff2');font-weight:400}@font-face{font-family:PlexMono;src:url('${mono}') format('woff2');font-weight:400}`
}
