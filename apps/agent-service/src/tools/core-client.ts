/**
 * Minimal typed HTTP client for agent-service to call core-service.
 * Uses fetch natively (Node 18+).
 */
export type CoreClientOptions = {
  baseUrl: string
  token?: string
}

export class CoreClient {
  constructor(public opts: CoreClientOptions) {}

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.opts.baseUrl}${path}`
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (this.opts.token) headers["Authorization"] = `Bearer ${this.opts.token}`

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error?.message || `Core-service ${method} ${path} erro ${res.status}`)
    }
    return res.json()
  }

  get<T = any>(path: string) { return this.request<T>("GET", path) }
  post<T = any>(path: string, body: unknown) { return this.request<T>("POST", path, body) }
  patch<T = any>(path: string, body: unknown) { return this.request<T>("PATCH", path, body) }
  delete<T = any>(path: string) { return this.request<T>("DELETE", path) }
}
