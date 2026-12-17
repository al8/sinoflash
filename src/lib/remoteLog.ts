// Phone diagnostics. In the LAN build (`npm run app:lan`), log lines are sent to the Mac's
// server, which prints them, so speech problems on the phone can be read on the Mac. In every
// other build `import.meta.env.MODE` isn't 'lan', so this is a no-op and is dropped.

let queue: string[] = []
let timer: ReturnType<typeof setTimeout> | undefined

function flush() {
  timer = undefined
  const body = queue.join('\n')
  queue = []
  void fetch('/__log', { method: 'POST', body, keepalive: true }).catch(() => {})
}

export function rlog(message: string) {
  if (import.meta.env.MODE !== 'lan') return
  queue.push(`${(performance.now() / 1000).toFixed(2)}s ${message}`)
  timer ??= setTimeout(flush, 250)
}
