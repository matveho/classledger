export function fontFaces(regular: string, semibold: string): string {
  return `@font-face{font-family:PlexMono;src:url('${regular}') format('woff2');font-weight:400}@font-face{font-family:PlexMono;src:url('${semibold}') format('woff2');font-weight:600}`
}
