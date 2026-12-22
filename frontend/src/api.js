import { emitAuthReset } from './cache.js'

async function req(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/login') {
      emitAuthReset()
    }
    const err = new Error(data.error || 'Request failed. Try again later.')
    err.status = res.status
    err.missing = data.missing || null
    err.data = data
    throw err
  }
  return data
}

export const api = {
  login: (key) => req('/api/login', {
    method: 'POST',
    body: JSON.stringify({ key })
  }),
  logout: () => req('/api/logout', { method: 'POST', body: '{}' }),
  me: () => req('/api/me'),
  pages: () => req('/api/pages'),
  disconnectPage: (pageId) => req(`/api/pages/${pageId}`, { method: 'DELETE' }),
  connectToken: (token) => req('/api/connect/token', {
    method: 'POST',
    body: JSON.stringify({ token })
  }),
  connectStatus: () => req('/api/connect/status'),
  connectSecret: (secret) => req('/api/connect/secret', {
    method: 'POST',
    body: JSON.stringify({ secret })
  }),
  connectPages: () => req('/api/connect/pages'),
  connectSelect: (pageId) => req('/api/connect/select', {
    method: 'POST',
    body: JSON.stringify({ page_id: pageId })
  }),
  webhookStatus: (pageId) => req(`/api/pages/${pageId}/webhook`),
  subscribeWebhook: (pageId) => req(`/api/pages/${pageId}/webhook/subscribe`, {
    method: 'POST',
    body: '{}'
  }),
  conversations: (pageId) => req(`/api/pages/${pageId}/conversations`),
  conversationMessages: (pageId, convId) => req(`/api/pages/${pageId}/conversations/${encodeURIComponent(convId)}/messages`),
  sendMessage: (pageId, convId, message) => req(`/api/pages/${pageId}/conversations/${encodeURIComponent(convId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ message })
  })
}

export function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function formatRelativeTime(input) {
  if (!input) return ''
  const ts = typeof input === 'number' ? input : new Date(input).getTime()
  if (!ts || isNaN(ts)) return ''
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diff < 10) return 'just now'
  if (diff < 60) return `${diff}s ago`
  const mins = Math.floor(diff / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return formatDate(new Date(ts).toISOString())
}