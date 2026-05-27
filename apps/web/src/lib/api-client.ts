import axios from "axios"

const AUTH_URL = process.env.NEXT_PUBLIC_AUTH_SERVICE_URL ?? "http://127.0.0.1:3001"
const CORE_URL = process.env.NEXT_PUBLIC_CORE_SERVICE_URL ?? "http://127.0.0.1:3002"
const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_SERVICE_URL ?? "http://127.0.0.1:3003"
const MEDIA_URL = process.env.NEXT_PUBLIC_MEDIA_SERVICE_URL ?? "http://127.0.0.1:3004"
const PUBLISH_URL = process.env.NEXT_PUBLIC_PUBLISH_SERVICE_URL ?? "http://127.0.0.1:3005"

export const authApi = axios.create({
  baseURL: AUTH_URL,
  withCredentials: true,
})

export const coreApi = axios.create({
  baseURL: CORE_URL,
  withCredentials: true,
})

export const agentApi = axios.create({
  baseURL: AGENT_URL,
  withCredentials: true,
})

export const mediaApi = axios.create({
  baseURL: MEDIA_URL,
  withCredentials: true,
})

export const publishApi = axios.create({
  baseURL: PUBLISH_URL,
  withCredentials: true,
})

let accessToken: string | null = null
let refreshPromise: Promise<string | null> | null = null

function getStoredAccessToken() {
  if (accessToken) return accessToken
  if (typeof window === "undefined") return null
  return localStorage.getItem("viralyzer_access_token")
}

export function setAccessToken(token: string | null) {
  accessToken = token
  if (typeof window !== "undefined") {
    if (token) localStorage.setItem("viralyzer_access_token", token)
    else localStorage.removeItem("viralyzer_access_token")
  }

  for (const client of [authApi, coreApi, agentApi, mediaApi, publishApi]) {
    if (token) {
      client.defaults.headers.common.Authorization = `Bearer ${token}`
    } else {
      delete client.defaults.headers.common.Authorization
    }
  }
}

export function restoreAccessToken() {
  if (typeof window === "undefined") return null
  const token = localStorage.getItem("viralyzer_access_token")
  if (token) setAccessToken(token)
  return token
}

for (const client of [authApi, coreApi, agentApi, mediaApi, publishApi]) {
  client.interceptors.request.use((config) => {
    const token = getStoredAccessToken()
    if (token) {
      accessToken = token
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  })
}

async function refreshAccessToken() {
  refreshPromise ??= authApi
    .post("/auth/refresh")
    .then((response) => response.data?.data?.accessToken ?? null)
    .catch(() => null)
    .finally(() => {
      refreshPromise = null
    })

  const token = await refreshPromise
  if (token) setAccessToken(token)
  return token
}

for (const client of [coreApi, agentApi, mediaApi, publishApi]) {
  client.interceptors.response.use(
    (response) => response,
    async (error) => {
      const originalRequest = error.config
      if (error.response?.status !== 401 || originalRequest?._retry) {
        throw error
      }

      originalRequest._retry = true
      const token = await refreshAccessToken()
      if (!token) {
        setAccessToken(null)
        throw error
      }

      originalRequest.headers.Authorization = `Bearer ${token}`
      return client.request(originalRequest)
    },
  )
}
