/** GOXF: words that mean Muse is using its cloud computer / remote browser. */
export const MUSE_BROWSER_HINT = /浏览器|云电脑|(?:^|[_\W])(?:browser|computer|open[_ ]url|navigate|screenshot)(?=$|[_\W])/i

/** Does this reply look like Muse is working in its browser? (session card, a browser tool, or the words). */
export function museBrowserHint(message: {
  text: string
  tools?: ReadonlyArray<{ name: string; toolType?: string | null }>
  richWidgets?: ReadonlyArray<{ kind: string; cardType?: string }>
} | undefined): boolean {
  if (!message) return false
  return Boolean(
    message.richWidgets?.some((widget) => widget.kind === 'session_card' && widget.cardType !== 'vault') ||
    message.tools?.some((tool) => MUSE_BROWSER_HINT.test(`${tool.name} ${tool.toolType ?? ''}`)) ||
    MUSE_BROWSER_HINT.test(message.text)
  )
}
