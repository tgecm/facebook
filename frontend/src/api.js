async function req(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed. Try again later.')
    err.missing = data.missing || null
    err.data = data
    throw err
  }
  return data
}

export const api = {
  login: (email, password) => req('/api/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => req('/api/logout', { method: 'POST', body: '{}' }),
  me: () => req('/api/me'),
  pages: () => req('/api/pages'),
  posts: (pageId) => req(`/api/pages/${pageId}/posts`),
  postDetail: (pageId, postId) => req(`/api/pages/${pageId}/posts/${postId}`),
  publish: (pageId, message, link) => req(`/api/pages/${pageId}/posts`, {
    method: 'POST',
    body: JSON.stringify({ message, link: link || '' })
  }),
  validateToken: (token) => req('/api/pages/validate', {
    method: 'POST',
    body: JSON.stringify({ token })
  }),
  addPage: (token) => req('/api/pages', {
    method: 'POST',
    body: JSON.stringify({ token })
  }),
  removePage: (pageId) => req(`/api/pages/${pageId}`, { method: 'DELETE' }),
  pagePermissions: (pageId) => req(`/api/pages/${pageId}/permissions`),
  recheckPermissions: (pageId) => req(`/api/pages/${pageId}/permissions/recheck`, {
    method: 'POST',
    body: '{}'
  }),
  conversations: (pageId) => req(`/api/pages/${pageId}/conversations`),
  conversationMessages: (pageId, convId) => req(`/api/pages/${pageId}/conversations/${encodeURIComponent(convId)}/messages`),
  sendMessage: (pageId, convId, message) => req(`/api/pages/${pageId}/conversations/${encodeURIComponent(convId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ message })
  }),
  getPrompts: () => req('/api/settings/prompts'),
  savePrompts: (facebook_prompt, messenger_prompt) => req('/api/settings/prompts', {
    method: 'PUT',
    body: JSON.stringify({ facebook_prompt, messenger_prompt })
  })
}

export function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d)) return iso
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}
