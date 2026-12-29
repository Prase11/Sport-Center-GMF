export class ApiError extends Error {
  constructor(code, message, status, details) {
    super(message)
    Object.assign(this, { code, status, details })
  }
}
let onSignedOut = () => {}
export const whenSignedOut = (fn) => { onSignedOut = fn }

export async function api(path, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('OFFLINE', 'Tidak terhubung ke server. Periksa Wi-Fi, lalu coba lagi.', 0)
  }
  const data = await res.json().catch(() => null)
  if (res.ok) return data
  if (res.status === 401 && path !== '/login') onSignedOut()
  throw new ApiError(data?.code ?? 'SERVER', data?.message ?? 'Terjadi gangguan di server. Coba lagi.', res.status, data?.details)
}
export const post = (path, body = {}) => api(path, { method: 'POST', body })
export const put = (path, body = {}) => api(path, { method: 'PUT', body })
