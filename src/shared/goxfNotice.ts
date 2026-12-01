/**
 * GOXF fork: the bottom-right update notices live in their own transparent view stacked above
 * every embedded web page (Muse etc.), so pages keep their full height instead of being cut short.
 */
export const GOXF_NOTICE_CHANNELS = {
  /** overlay → main: height of the notice stack in px (0 = nothing shown). */
  size: 'goxf:notice:size',
  /** main window → main → overlay: whether any bot is replying (updates wait for it). */
  busy: 'goxf:notice:busy'
} as const

/** Overlay width: one 340px card plus room for its shadow. */
export const NOTICE_OVERLAY_WIDTH = 380
/** Room below/above the stack for the card shadow. */
export const NOTICE_OVERLAY_PAD = 24

export interface GoxfNoticeBridge {
  reportHeight(height: number): void
  setBusy(busy: boolean): void
  onBusy(listener: (busy: boolean) => void): () => void
}
