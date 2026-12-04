/** GOXF fork: hand a chat file to the system (default browser for HTML, the registered app for the rest). */
export const GOXF_OPEN_FILE_CHANNELS = {
  open: 'goxf:open-file:open'
} as const

export type GoxfOpenFileRequest =
  /** A plain http(s) link: opened in the default browser as is. */
  | { url: string }
  /** Bytes the renderer already holds: written to a temp file, then opened. */
  | { name: string; dataBase64?: string; text?: string }

export interface GoxfOpenFileBridge {
  open(req: GoxfOpenFileRequest): Promise<{ ok: boolean; error?: string }>
}

/** Never hand these to the shell: opening them would run them. */
const BLOCKED_EXT = new Set([
  'exe', 'com', 'bat', 'cmd', 'ps1', 'psm1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'msi', 'msp', 'scr',
  'pif', 'hta', 'cpl', 'lnk', 'jar', 'reg', 'sh', 'app', 'command', 'appref-ms', 'url', 'scf', 'inf', 'dll'
])

export function fileExtension(name: string): string {
  const m = /\.([a-z0-9-]{1,12})$/i.exec(name.trim())
  return m ? m[1]!.toLowerCase() : ''
}

export function isBlockedOpenName(name: string): boolean {
  return BLOCKED_EXT.has(fileExtension(name))
}
