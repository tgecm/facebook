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
  IconFeed,
  IconLock,
  IconRefresh,
  IconSearch,
  IconSend,
  IconShield
} from '../icons.jsx'
import {
  getInitials,
  PermissionMatrix,
  REQUIRED_PERMISSIONS
} from './PagesAndPosts.jsx'

const PROMPT_MAX = 8000

export function LoginView({ onSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const data = await api.login(email.trim(), password)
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
                <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.7v3h2.5V21h3.3z" />
              </svg>
            </div>
            <div>
              <div className="login-aside-name">Page Console</div>
              <div className="login-aside-tag">Meta Graph API v27.0</div>
            </div>
          </div>

          <div className="login-aside-copy">
            <h2>Direct, transparent control over your Facebook Page.</h2>
            <p>
              Inspect live Graph API permissions, review published posts and engagement,
              and respond to Messenger threads from one focused workspace.
            </p>
          </div>

          <ul className="login-feature-list">
            <li>
              <span className="feature-icon"><IconFeed /></span>
              <div>
                <div className="feature-title">Explicit Post Publishing</div>
                <div className="feature-desc">Preview and confirm every post before it goes live.</div>
              </div>
            </li>
            <li>
              <span className="feature-icon"><IconChat /></span>
              <div>
                <div className="feature-title">Unified Messenger Inbox</div>
                <div className="feature-desc">Read threads and reply directly with instant sync.</div>
              </div>
            </li>
            <li>
              <span className="feature-icon"><IconShield /></span>
              <div>
                <div className="feature-title">Encrypted Token Vault</div>
                <div className="feature-desc">AES-256-GCM server-side storage with live scope checks.</div>
              </div>
            </li>
          </ul>
        </div>

        <div className="login-aside-foot">
          <IconLock />
          <span>Server-side Graph API proxy · Zero tokens in browser storage</span>
        </div>
      </div>

      <div className="login-main">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <div className="brand-mark">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.7v3h2.5V21h3.3z" />
              </svg>
            </div>
            <span>Page Console</span>
          </div>

          <div className="login-header">
            <h1>Sign in</h1>
            <p className="muted-sm">Enter your administrator or reviewer credentials to continue.</p>
          </div>

          <form onSubmit={submit} className="login-form">
            <div className="form-field">
              <label className="field-label" htmlFor="login-email">Email address</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="username"
                placeholder="name@company.com"
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="login-password">Password</label>
              <div className="input-with-action">
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  className="input-inline-btn"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  title={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <IconEyeOff /> : <IconEye />}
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
          <p className="muted-sm">Connect a Facebook Page first to access Messenger conversations.</p>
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
                  <div className="avatar-sm avatar-fallback">{getInitials(name)}</div>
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
                  <div className="avatar-sm avatar-fallback">
                    {getInitials(selectedConv?.participant_name || 'Customer')}
                  </div>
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

export function PermissionsView({ pagesQuery, onGoToPages, toast }) {
  const [busyId, setBusyId] = useState(null)
  const [pageErrors, setPageErrors] = useState({})
  const pages = pagesQuery.data?.pages || []

  async function recheck(page) {
    setBusyId(page.id)
    setPageErrors((prev) => ({ ...prev, [page.id]: '' }))
    try {
      const data = await api.recheckPermissions(page.id)
      const nowIso = new Date().toISOString()
      mutateCache('pages', (prev) => {
        const list = (prev && prev.pages) || []
        return {
          pages: list.map((p) => {
            if (p.id !== page.id) return p
            return {
              ...p,
              name: data.page?.name || p.name,
              category: data.page?.category || p.category,
              followers: data.page?.followers ?? p.followers,
              picture_url: data.page?.picture_url || p.picture_url,
              permissions: data.permissions || p.permissions,
              last_checked_at: nowIso
            }
          })
        }
      })
      toast(`Permissions verified for ${page.name}`, 'ok')
    } catch (err) {
      setPageErrors((prev) => ({ ...prev, [page.id]: err.message }))
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1>Permissions & Token Health</h1>
          <p className="view-subtitle">
            Stored Meta Graph API scopes load instantly from SQLite. Run a live re-check any time.
          </p>
        </div>
      </div>

      {pagesQuery.error && <div className="alert alert-error">{pagesQuery.error}</div>}

      {pagesQuery.isLoading && (
        <div className="surface-card">
          <div className="skel skel-line w-40" />
          <div className="skel skel-line w-85" />
          <div className="skel skel-line w-85" />
        </div>
      )}

      {!pagesQuery.isLoading && pages.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon"><IconShield /></div>
          <h3>No Pages connected</h3>
          <p className="muted-sm">Connect a Facebook Page to inspect its granted permissions.</p>
          <button type="button" className="btn btn-primary" onClick={onGoToPages}>Go to Pages</button>
        </div>
      )}

      {pages.map((p) => {
        const perms = p.permissions || []
        const grantedCount = perms.filter((item) => item.granted).length
        const pct = Math.round((grantedCount / REQUIRED_PERMISSIONS.length) * 100)
        return (
          <div className="surface-card perm-card" key={p.id}>
            <div className="perm-card-head">
              <div className="page-identity">
                {p.picture_url ? (
                  <img className="avatar-md" src={p.picture_url} alt="" />
                ) : (
                  <div className="avatar-md avatar-fallback">{getInitials(p.name)}</div>
                )}
                <div>
                  <div className="page-title">{p.name}</div>
                  <div className="meta-line">
                    <span className="mono-text">ID {p.id}</span>
                    {p.token_last4 && <span className="mono-text">Token ...{p.token_last4}</span>}
                    {p.last_checked_at && <span>Checked {formatDate(p.last_checked_at)}</span>}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busyId === p.id}
                onClick={() => recheck(p)}
              >
                <IconRefresh className={busyId === p.id ? 'spin' : ''} />
                <span>{busyId === p.id ? 'Checking Meta...' : 'Re-check live'}</span>
              </button>
            </div>

            <div className="progress-row">
              <div className="progress-track">
                <div
                  className={`progress-fill ${pct === 100 ? 'is-full' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="muted-xs tabular">
                <IconShield style={{ verticalAlign: '-3px', marginRight: 4 }} />
                {grantedCount} of {REQUIRED_PERMISSIONS.length} granted
              </span>
            </div>

            {pageErrors[p.id] && <div className="alert alert-error">{pageErrors[p.id]}</div>}

            <PermissionMatrix permissions={perms} />
          </div>
        )
      })}
    </div>
  )
}

export function PromptsView({ toast }) {
  const fetcher = useCallback(() => api.getPrompts(), [])
  const promptsQuery = useCachedQuery('prompts', fetcher, {
    staleTime: 5 * 60 * 1000,
    maxAge: 24 * 3600 * 1000
  })

  const [fbPrompt, setFbPrompt] = useState('')
  const [msPrompt, setMsPrompt] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (promptsQuery.data && !dirty) {
      setFbPrompt(promptsQuery.data.facebook_prompt || '')
      setMsPrompt(promptsQuery.data.messenger_prompt || '')
    }
  }, [promptsQuery.data, dirty])

  const save = useCallback(async () => {
    if (saving) return
    setError('')
    setSaving(true)
    try {
      const saved = await api.savePrompts(fbPrompt, msPrompt)
      mutateCache('prompts', {
        facebook_prompt: saved.facebook_prompt ?? fbPrompt,
        messenger_prompt: saved.messenger_prompt ?? msPrompt
      })
      setDirty(false)
      toast('AI prompts saved', 'ok')
    } catch (err) {
      setError(err.message)
      toast(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }, [fbPrompt, msPrompt, saving, toast])

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (dirty && !saving) save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dirty, saving, save])

  function insertPlaceholder(target, token) {
    setDirty(true)
    if (target === 'fb') {
      setFbPrompt((prev) => (prev + (prev && !prev.endsWith(' ') ? ' ' : '') + token).slice(0, PROMPT_MAX))
    } else {
      setMsPrompt((prev) => (prev + (prev && !prev.endsWith(' ') ? ' ' : '') + token).slice(0, PROMPT_MAX))
    }
  }

  function resetDraft() {
    setFbPrompt(promptsQuery.data?.facebook_prompt || '')
    setMsPrompt(promptsQuery.data?.messenger_prompt || '')
    setDirty(false)
    setError('')
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1>AI Prompts</h1>
          <p className="view-subtitle">Configure system instructions for Facebook Page and Messenger AI agents.</p>
        </div>
        <div className="header-actions">
          {dirty && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetDraft} disabled={saving}>
              Discard
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || (!dirty && !promptsQuery.isLoading)}
            onClick={save}
          >
            <IconCheck />
            <span>{saving ? 'Saving...' : dirty ? 'Save changes' : 'Saved'}</span>
          </button>
        </div>
      </div>

      {promptsQuery.error && <div className="alert alert-error">{promptsQuery.error}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {promptsQuery.isLoading ? (
        <div className="prompts-grid">
          {[1, 2].map((n) => (
            <div className="surface-card" key={n}>
              <div className="skel skel-line w-40" />
              <div className="skel skel-block" />
            </div>
          ))}
        </div>
      ) : (
        <div className="prompts-grid">
          <div className="surface-card prompt-card">
            <div className="prompt-card-head">
              <div>
                <h3>Facebook Agent Prompt</h3>
                <p className="muted-xs">Applied to Facebook Page AI workflows.</p>
              </div>
              <span className={`char-badge tabular ${fbPrompt.length > 7200 ? 'warn' : ''}`}>
                {fbPrompt.length} / {PROMPT_MAX}
              </span>
            </div>

            <div className="token-chips">
              <span className="muted-xs">Variables:</span>
              <button type="button" className="chip-btn" onClick={() => insertPlaceholder('fb', '{{page_name}}')}>
                {'{{page_name}}'}
              </button>
              <button type="button" className="chip-btn" onClick={() => insertPlaceholder('fb', '{{shop_name}}')}>
                {'{{shop_name}}'}
              </button>
            </div>

            <textarea
              className="prompt-editor"
              rows={13}
              value={fbPrompt}
              onChange={(e) => { setFbPrompt(e.target.value); setDirty(true) }}
              maxLength={PROMPT_MAX}
              placeholder="Write instructions for the Facebook Page AI agent..."
            />
          </div>

          <div className="surface-card prompt-card">
            <div className="prompt-card-head">
              <div>
                <h3>Messenger Agent Prompt</h3>
                <p className="muted-xs">Prepended before incoming customer messages.</p>
              </div>
              <span className={`char-badge tabular ${msPrompt.length > 7200 ? 'warn' : ''}`}>
                {msPrompt.length} / {PROMPT_MAX}
              </span>
            </div>

            <div className="token-chips">
              <span className="muted-xs">Variables:</span>
              <button type="button" className="chip-btn" onClick={() => insertPlaceholder('ms', '{{page_name}}')}>
                {'{{page_name}}'}
              </button>
              <button type="button" className="chip-btn" onClick={() => insertPlaceholder('ms', '{{shop_name}}')}>
                {'{{shop_name}}'}
              </button>
            </div>

            <textarea
              className="prompt-editor"
              rows={13}
              value={msPrompt}
              onChange={(e) => { setMsPrompt(e.target.value); setDirty(true) }}
              maxLength={PROMPT_MAX}
              placeholder="Write instructions for Messenger AI replies..."
            />
          </div>
        </div>
      )}

      <div className="prompt-footer-note muted-xs">
        Tip: Press <kbd>Ctrl</kbd>+<kbd>S</kbd> or <kbd>Cmd</kbd>+<kbd>S</kbd> any time to save changes.
      </div>
    </div>
  )
}
