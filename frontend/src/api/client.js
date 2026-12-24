// The Vite proxy and Vercel rewrite both keep cookies on the UI origin.
let refreshing
export async function api(path, body, method = body === undefined ? 'GET' : 'POST', retry = true) {
  let response
  try {
    response = await fetch('/api/v1' + path, {
      method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(30000),
      headers: { Accept: 'application/json', ...(body !== undefined && {'Content-Type':'application/json'}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Không kết nối được máy chủ. Vui lòng kiểm tra mạng và tải lại.')
  }
  const result = await response.json().catch(() => null)
  if (retry && !['/auth/login','/auth/register','/auth/refresh'].includes(path) &&
      (response.status === 401 || (response.status === 403 && result?.message?.includes('Token')))) {
    refreshing ??= api('/auth/refresh', {}, 'POST', false).finally(() => { refreshing = null })
    await refreshing
    return api(path, body, method, false)
  }
  if (!response.ok || !result || result.status !== 'success') {
    const error = new Error(result?.message || 'Máy chủ trả về lỗi HTTP ' + response.status)
    error.status = response.status
    throw error
  }
  return result.data
}
