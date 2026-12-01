export interface Rgba { r: number; g: number; b: number; a: number }
export function tokens(block: string): Record<string, string>
export function parseColor(value: string): Rgba | undefined
export function contrast(fg: Rgba, bg: Rgba): number
export function check(css: string): { pairs: number; failures: string[] }
