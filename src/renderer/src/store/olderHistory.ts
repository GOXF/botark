/**
 * GOXF 2026-12-08: "nothing older on Hark" holds only for the message it was asked before.
 * A later snapshot can replace the list with a newer window (Hark sends only the recent stretch), so an end
 * remembered for an earlier oldest message must not stop scrolling up past the new, later oldest one.
 * Seen on the user's dev machine: history before the first message at 7:43 said hasMore:false; the 8:36 snapshot
 * then started at 7:49, and the room could never load 7:43-7:49 again.
 */
export class OlderHistoryEnds {
  private ends = new Map<string, string>()
  /** Hark said there is nothing before `oldestId`. */
  mark(key: string, oldestId: string): void {
    this.ends.set(key, oldestId)
  }
  /** Nothing older to fetch, as long as the list still starts at the message the end was found for. */
  done(key: string, oldestId: string | undefined): boolean {
    const at = this.ends.get(key)
    return at !== undefined && (oldestId === undefined || at === oldestId)
  }
}

/** The oldest message that came from Hark (local rows like dividers carry no hark_ id). */
export const oldestHarkId = (list: readonly { id: string }[]): string | undefined =>
  list.find((m) => /^hark_(u_)?/.test(m.id))?.id
