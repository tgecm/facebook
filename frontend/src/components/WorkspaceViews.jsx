import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, formatDate, formatRelativeTime } from '../api.js'
import {
  mutateCache,
  prefetchQuery,
  setCacheUser,
  setSessionHint,
  useCachedQuery
} from '../cache.js'
import {
  IconChat,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLock,
  IconRefresh,
  IconSearch,
  IconSend
} from '../icons.jsx'

export function getInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

export function LoginView({ onSuccess }) {
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const data = await api.login(key)
      setCacheUser(data.email)
      setSessionHint(data.email)
      onSuccess(data.email)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-split">
      <div className="login-aside">
        <div className="login-aside-grid" aria-hidden="true" />
        <div className="login-aside-inner">
          <div className="login-aside-brand">
            <div className="brand-mark brand-mark-lg">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2.5L21 21h-3.6l-1.9-4.6H8.5L6.6 21H3L12 2.5zm0 7.1l-2.4 5.8h4.8L12 9.6z" />
              </svg>
            </div>
            <div>
              <div className="login-aside-name">Agent Console</div>
              <div className="login-aside-tag">Messenger support chat</div>
            </div>
          </div>

          <div className="login-aside-copy">
            <h2>Customer support chat for your Page.</h2>
            <p>
              Read Messenger conversations and reply to customers from one
              simple workspace.
            </p>
          </div>
        </div>

        <div className="login-aside-foot">
          <IconLock />
          <span>Key-only sign-in · Page tokens stay on the server</span>
        </div>
      </div>

      <div className="login-main">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <div className="brand-mark">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2.5L21 21h-3.6l-1.9-4.6H8.5L6.6 21H3L12 2.5zm0 7.1l-2.4 5.8h4.8L12 9.6z" />
              </svg>
            </div>
            <span>Agent Console</span>
          </div>

          <div className="login-header">
            <h1>Sign in</h1>
            <p className="muted-sm">Enter the access key to continue.</p>
          </div>

          <form onSubmit={submit} className="login-form">
            <div className="form-field">
              <label className="field-label" htmlFor="login-key">Access key</label>
              <div className="input-with-action">
                <input
                  id="login-key"
                  type={showKey ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  required
                  autoComplete="off"
                  placeholder="Enter access key"
                  autoFocus
                />
                <button
                  type="button"
                  className="input-inline-btn"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide key' : 'Show key'}
                  title={showKey ? 'Hide key' : 'Show key'}
                >
                  {showKey ? <IconEyeOff /> : <IconEye />}
                </button>
              </div>
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={busy}>
              {busy ? 'Signing in...' : 'Sign in to console'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export function MessengerView({ pages, activePageId, onSelectPage, initialConvId, onConvRouteChange, toast }) {
  const pageId = activePageId || pages?.[0]?.id || ''
  const activePage = useMemo(() => (pages || []).find((p) => p.id === pageId) || null, [pages, pageId])

  const [selectedId, setSelectedId] = useState(initialConvId || '')
  const [search, setSearch] = useState('')
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const endRef = useRef(null)

  useEffect(() => {
    setSelectedId(initialConvId || '')
    setSendError('')
  }, [pageId, initialConvId])

  const convsFetcher = useCallback(() => api.conversations(pageId), [pageId])
  const convsQuery = useCachedQuery(pageId ? `convs:${pageId}` : null, convsFetcher, {
    staleTime: 20000,
    maxAge: 6 * 3600 * 1000,
    enabled: Boolean(pageId)
  })

  const convs = convsQuery.data?.conversations || []
  const convNote = convsQuery.data?.note || ''

  const selectedConv = useMemo(
    () => convs.find((c) => (c.conversation_id || c.id) === selectedId) || null,
    [convs, selectedId]
  )

  const msgsFetcher = useCallback(
    () => api.conversationMessages(pageId, selectedId),
    [pageId, selectedId]
  )
  const msgsQuery = useCachedQuery(
    pageId && selectedId ? `msgs:${pageId}:${selectedId}` : null,
    msgsFetcher,
    {
      staleTime: 15000,
      maxAge: 6 * 3600 * 1000,
      enabled: Boolean(pageId && selectedId)
    }
  )

  const messages = msgsQuery.data?.messages || []

  useEffect(() => {
    if (endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'auto', block: 'end' })
    }
  }, [selectedId, messages.length])

  const filteredConvs = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return convs
    return convs.filter((c) => {
      const name = (c.participant_name || c.participant || '').toLowerCase()
      const cid = (c.conversation_id || c.id || '').toLowerCase()
      return name.includes(q) || cid.includes(q)
    })
  }, [convs, search])

  function selectConversation(c) {
    const cid = c.conversation_id || c.id
    setSelectedId(cid)
    setSendError('')
    setReply('')
    if (onConvRouteChange) onConvRouteChange(pageId, cid)
  }

  const prefetchMessages = useCallback((cid) => {
    if (!pageId || !cid) return
    prefetchQuery(`msgs:${pageId}:${cid}`, () => api.conversationMessages(pageId, cid), 15000)
  }, [pageId])

  async function sendReply() {
    const text = reply.trim()
    if (!selectedId || !text || sending) return

    const optimisticId = `opt-${Date.now()}`
    const optimisticMsg = {
      message_id: optimisticId,
      sender_psid: pageId,
      sender_name: activePage?.name || 'Page',
      direction: 'out',
      text,
      created_time: new Date().toISOString(),
      _optimistic: true
    }

    setSending(true)
    setSendError('')
    setReply('')

    const msgKey = `msgs:${pageId}:${selectedId}`
    mutateCache(msgKey, (prev) => ({
      messages: [...((prev && prev.messages) || []), optimisticMsg]
    }))

    try {
      const data = await api.sendMessage(pageId, selectedId, text)
      const confirmed = data.message || { ...optimisticMsg, _optimistic: false }
      mutateCache(msgKey, (prev) => ({
        messages: ((prev && prev.messages) || []).map((m) =>
          m.message_id === optimisticId ? confirmed : m
        )
      }))
      mutateCache(`convs:${pageId}`, (prev) => {
        const list = (prev && prev.conversations) || []
        const updated = list.map((c) => {
          if ((c.conversation_id || c.id) !== selectedId) return c
          return {
            ...c,
            updated_time: confirmed.created_time || new Date().toISOString(),
            message_count: (c.message_count || 0) + 1
          }
        })
        updated.sort((a, b) => new Date(b.updated_time || 0) - new Date(a.updated_time || 0))
        return { ...(prev || {}), conversations: updated }
      })
    } catch (err) {
      mutateCache(msgKey, (prev) => ({
        messages: ((prev && prev.messages) || []).filter((m) => m.message_id !== optimisticId)
      }))
      setReply((curr) => curr || text)
      setSendError(err.message)
      toast('Message could not be sent', 'error')
    } finally {
      setSending(false)
    }
  }

  if (pages && pages.length === 0) {
    return (
      <div className="view-container">
        <div className="empty-state">
          <div className="empty-icon"><IconChat /></div>
          <h3>No Pages connected</h3>
          <p className="muted-sm">Connect an Agent Page first to access Messenger conversations.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="view-container inbox-view">
      <div className="view-header">
        <div>
          <h1>Messenger Inbox</h1>
          <p className="view-subtitle">
            {activePage ? `Conversations for ${activePage.name}` : 'Read and reply to Page messages'}
          </p>
        </div>
        <div className="header-actions">
          {pages && pages.length > 1 && (
            <select
              className="select-compact"
              value={pageId}
              onChange={(e) => onSelectPage(e.target.value)}
              aria-label="Select Page"
            >
              {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              convsQuery.refetch()
              if (selectedId) msgsQuery.refetch()
            }}
            disabled={convsQuery.isValidating || msgsQuery.isValidating}
          >
            <IconRefresh className={(convsQuery.isValidating || msgsQuery.isValidating) ? 'spin' : ''} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {convsQuery.error && <div className="alert alert-error">{convsQuery.error}</div>}
      {convNote && <div className="alert alert-info">{convNote}</div>}

      <div className="inbox-shell">
        <aside className="inbox-sidebar">
          <div className="inbox-search">
            <div className="input-icon-wrap">
              <IconSearch className="input-leading-icon" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search threads..."
              />
            </div>
          </div>

          <div className="thread-list">
            {convsQuery.isLoading && (
              <div className="thread-skeletons">
                {[1, 2, 3, 4].map((n) => (
                  <div className="thread-skel" key={n}>
                    <div className="skel skel-avatar-sm" />
                    <div className="grow">
                      <div className="skel skel-line w-65" />
                      <div className="skel skel-line w-40" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!convsQuery.isLoading && filteredConvs.length === 0 && (
              <div className="thread-empty">
                {search ? 'No matching threads' : 'No conversations yet'}
              </div>
            )}

            {filteredConvs.map((c) => {
              const cid = c.conversation_id || c.id
              const name = c.participant_name || c.participant || 'Customer'
              const isActive = cid === selectedId
              return (
                <button
                  type="button"
                  key={cid}
                  className={isActive ? 'thread-item active' : 'thread-item'}
                  onClick={() => selectConversation(c)}
                  onMouseEnter={() => prefetchMessages(cid)}
                >
                  {c.participant_picture ? (
                    <img className="avatar-sm" src={c.participant_picture} alt="" />
                  ) : (
                    <div className="avatar-sm avatar-fallback">{getInitials(name)}</div>
                  )}
                  <div className="grow min-w-0">
                    <div className="thread-top">
                      <span className="thread-name">{name}</span>
                      <span className="thread-time">{formatRelativeTime(c.updated_time)}</span>
                    </div>
                    <div className="thread-meta">
                      {c.message_count != null ? `${c.message_count} messages` : cid}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </aside>

        <section className="inbox-pane">
          {!selectedId ? (
            <div className="pane-placeholder">
              <div className="empty-icon"><IconChat /></div>
              <div className="strong-text">Select a conversation</div>
              <div className="muted-sm">Choose a thread from the left to read and reply.</div>
            </div>
          ) : (
            <>
              <div className="pane-header">
                <div className="page-identity">
                  {selectedConv?.participant_picture ? (
                    <img className="avatar-sm" src={selectedConv.participant_picture} alt="" />
                  ) : (
                    <div className="avatar-sm avatar-fallback">
                      {getInitials(selectedConv?.participant_name || 'Customer')}
                    </div>
                  )}
                  <div>
                    <div className="strong-text">{selectedConv?.participant_name || 'Conversation'}</div>
                    <div className="muted-xs mono-text">
                      {selectedConv?.participant_psid ? `PSID ${selectedConv.participant_psid}` : selectedId}
                    </div>
                  </div>
                </div>
                <div className="muted-xs tabular">
                  {msgsQuery.isValidating ? 'Updating...' : msgsQuery.updatedAt ? `Synced ${formatRelativeTime(msgsQuery.updatedAt)}` : ''}
                </div>
              </div>

              <div className="message-stream">
                {msgsQuery.isLoading && messages.length === 0 && (
                  <div className="stream-skeletons">
                    <div className="skel skel-bubble left" />
                    <div className="skel skel-bubble right" />
                    <div className="skel skel-bubble left" />
                  </div>
                )}

                {msgsQuery.error && <div className="alert alert-error">{msgsQuery.error}</div>}
                {sendError && <div className="alert alert-error">{sendError}</div>}

                {!msgsQuery.isLoading && messages.length === 0 && !msgsQuery.error && (
                  <div className="pane-placeholder muted-sm">No messages in this thread yet.</div>
                )}

                {messages.map((m, i) => {
                  const outgoing = m.direction === 'out' || m.direction === 'outgoing' || m.is_outgoing || m.from_page
                  return (
                    <div
                      key={m.message_id || m.id || i}
                      className={`bubble-row ${outgoing ? 'is-out' : 'is-in'}${m._optimistic ? ' is-pending' : ''}`}
                    >
                      <div className="bubble">
                        <div className="bubble-text">{m.text || m.message || '(Attachment)'}</div>
                      </div>
                      <div className="bubble-meta">
                        <span>{m.sender_name || (outgoing ? 'Page' : 'Customer')}</span>
                        <span>{m._optimistic ? 'Sending...' : formatDate(m.created_time)}</span>
                      </div>
                    </div>
                  )
                })}
                <div ref={endRef} />
              </div>

              <div className="composer-bar">
                <textarea
                  rows={2}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      sendReply()
                    }
                  }}
                  maxLength={2000}
                  placeholder="Write a reply... (Enter to send, Shift+Enter for new line)"
                />
                <button
                  type="button"
                  className="btn btn-primary send-btn"
                  disabled={!reply.trim() || sending}
                  onClick={sendReply}
                >
                  <IconSend />
                  <span>{sending ? 'Sending' : 'Send'}</span>
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

// WebhookBar shows whether this app is subscribed to the Page's Messenger
// webhooks (pages_manage_metadata) and lets the admin subscribe.
export function WebhookBar({ pageId, toast }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!pageId) return
    try {
      setState(await api.webhookStatus(pageId))
    } catch {
      setState({ subscribed: false, fields: [], unknown: true })
    }
  }, [pageId])

  useEffect(() => { load() }, [load])

  async function subscribe() {
    setBusy(true)
    try {
      const data = await api.subscribeWebhook(pageId)
      setState(data)
      toast('Webhook subscribed for this Page')
    } catch (err) {
      toast(err.message || 'Subscribe failed', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!pageId || !state) return null
  const fields = state.fields || []
  return (
    <div className="webhook-bar">
      <span className={state.subscribed ? 'webhook-dot on' : 'webhook-dot'} />
      <span className="grow">
        {state.subscribed
          ? `Messenger webhook subscribed (${fields.join(', ')})`
          : 'Messenger webhook not subscribed for this Page'}
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={subscribe}
        disabled={busy}
      >
        {busy ? 'Subscribing...' : state.subscribed ? 'Re-subscribe' : 'Subscribe'}
      </button>
      {state.subscribed && <IconCheck className="webhook-check" />}
    </div>
  )
}


export function ConnectPanel({ onConnected, toast }) {
  const [token, setToken] = useState('')
  const [secretSet, setSecretSet] = useState(null)
  const [showSecretForm, setShowSecretForm] = useState(false)
  const [secret, setSecret] = useState('')
  const [pickPages, setPickPages] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.connectStatus()
      .then((d) => setSecretSet(Boolean(d.secret_set)))
      .catch(() => setSecretSet(false))
    const params = new URLSearchParams(window.location.search)
    const mode = params.get('connect')
    if (mode) {
      window.history.replaceState({}, '', window.location.pathname)
    }
    if (mode === 'pick') {
      api.connectPages()
        .then((d) => setPickPages(d.pages || []))
        .catch(() => setError('Connect session expired. Try Connect Page again.'))
    } else if (mode === 'error') {
      setError('Connecting did not finish. Try Connect Page again.')
    }
  }, [])

  async function connectWithToken(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const d = await api.connectToken(token.trim())
      setToken('')
      toast(`${d.page.name} connected.`)
      onConnected(d.page)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveSecret(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.connectSecret(secret.trim())
      setSecret('')
      setSecretSet(true)
      setShowSecretForm(false)
      toast('App secret saved. Now connect your Page.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function pick(page) {
    setBusy(true)
    setError('')
    try {
      const d = await api.connectSelect(page.id)
      setPickPages([])
      toast(`${d.page.name} connected.`)
      onConnected(d.page)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="connect-panel">
      {error && <div className="alert alert-error">{error}</div>}

      {pickPages.length > 0 ? (
        <>
          <p className="strong-text">Choose the Page to connect</p>
          <div className="page-select-list">
            {pickPages.map((p) => (
              <button
                type="button"
                key={p.id}
                className="page-select-item"
                disabled={busy}
                onClick={() => pick(p)}
              >
                {p.picture_url ? (
                  <img className="avatar-md" src={p.picture_url} alt="" />
                ) : (
                  <span className="avatar-md avatar-fallback">{getInitials(p.name)}</span>
                )}
                <span className="grow min-w-0">
                  <span className="strong-text">{p.name}</span>
                  <span className="muted-xs mono-text">Page ID {p.id}</span>
                </span>
                <span className="muted-sm">Connect</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <form onSubmit={connectWithToken} className="connect-secret-form">
            <p className="muted-sm">
              Paste a Page access token to connect a Page. Generate it in
              Messenger API Settings or Business Settings (System User).
            </p>
            <div className="connect-secret-row">
              <input
                type="password"
                className="input"
                placeholder="Page access token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
              />
              <button type="submit" className="btn btn-primary" disabled={busy || !token.trim()}>
                Connect Page
              </button>
            </div>
          </form>
          {secretSet === true && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => { window.location.href = '/api/connect/start' }}
            >
              Or connect with Facebook Login
            </button>
          )}
        </>
      )}
    </div>
  )
}
