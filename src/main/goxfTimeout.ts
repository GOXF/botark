/** GOXF: settle a promise within ms; on timeout resolve to `fallback` (the original keeps running, unobserved). */
export function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<{ value: T; timedOut: boolean }> {
  return new Promise((resolve) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      resolve({ value: fallback, timedOut: true })
    }, ms)
    ;(timer as { unref?: () => void }).unref?.()
    promise.then(
      (value) => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve({ value, timedOut: false })
      },
      () => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve({ value: fallback, timedOut: false })
      }
    )
  })
}
