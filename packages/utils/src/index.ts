export function formatDate(date: Date | string, tz = "America/Sao_Paulo"): string {
  const d = typeof date === "string" ? new Date(date) : date
  return d.toLocaleDateString("pt-BR", { timeZone: tz })
}

export function formatDateTime(date: Date | string, tz = "America/Sao_Paulo"): string {
  const d = typeof date === "string" ? new Date(date) : date
  return d.toLocaleString("pt-BR", { timeZone: tz })
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

export function truncate(str: string, max: number): string {
  if (str.length <= max) return str
  return str.slice(0, max - 3) + "..."
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function generateSlug(name: string): string {
  const base = slugify(name)
  const ts = Date.now().toString(36)
  return `${base}-${ts}`
}

export function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
  const result = {} as Pick<T, K>
  for (const key of keys) {
    if (key in obj) result[key] = obj[key]
  }
  return result
}

export type MemberRole = "OWNER" | "ADMIN" | "EDITOR" | "REVIEWER" | "CLIENT" | "VIEWER"

export const rolePermissions: Record<MemberRole, number> = {
  OWNER: 0xffff,
  ADMIN: 0xffff,
  EDITOR: 0x0fff,
  REVIEWER: 0x00ff,
  CLIENT: 0x003f,
  VIEWER: 0x0001,
}

export function canRole(role: string | undefined, allowed: MemberRole[]): boolean {
  return Boolean(role && allowed.includes(role as MemberRole))
}
