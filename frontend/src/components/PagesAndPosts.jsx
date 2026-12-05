import { useCallback, useMemo, useState } from 'react'
import { api, formatDate, formatRelativeTime } from '../api.js'
import {
  mutateCache,
  prefetchQuery,
  removeCache,
  useCachedQuery
} from '../cache.js'
import {
  IconArrowLeft,
  IconChat,
  IconCheck,
  IconExternal,
  IconEye,
  IconEyeOff,
  IconFeed,
  IconHeart,
  IconLink,
  IconPages,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShare,
  IconTrash,
  IconX
} from '../icons.jsx'

export const REQUIRED_PERMISSIONS = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'pages_messaging',
  'pages_manage_metadata',
  'business_management',
  'public_profile'
]

export function getInitials(name) {
  if (!name) return 'P'
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || name[0].toUpperCase()
}

export function PermissionMatrix({ permissions }) {
  const grantedSet = useMemo(() => new Set(
    (permissions || []).filter((p) => p.granted).map((p) => p.permission || p.name)
  ), [permissions])

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Permission Scope</th>
            <th className="col-right">Status</th>
          </tr>
        </thead>
        <tbody>
          {REQUIRED_PERMISSIONS.map((name) => {
            const ok = grantedSet.has(name)
            return (
              <tr key={name}>
                <td><code className="mono-code">{name}</code></td>
                <td className="col-right">
                  <span className={ok ? 'pill pill-ok' : 'pill pill-bad'}>
                    <span className="pill-dot" />
                    {ok ? 'Granted' : 'Missing'}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function SyncPill({ isValidating, updatedAt, onRefresh }) {
  return (
    <div className="sync-group">
      {updatedAt > 0 && (
        <span className="sync-meta tabular">
          {isValidating ? 'Syncing...' : `Updated ${formatRelativeTime(updatedAt)}`}
        </span>
      )}
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={onRefresh}
        disabled={isValidating}
        title="Refresh from server"
      >
        <IconRefresh className={isValidating ? 'spin' : ''} />
        <span>Refresh</span>
      </button>
    </div>
  )
}

function AddPageModal({ onSaved, onClose, toast }) {
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)

  async function validate(e) {
    e.preventDefault()
    if (!token.trim()) return
    setError('')
    setResult(null)
    setBusy(true)
    try {
      const data = await api.validateToken(token.trim())
      setResult(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setError('')
    setSaving(true)
    try {
      const created = await api.addPage(token.trim())
      mutateCache('pages', (prev) => {
        const list = (prev && prev.pages) || []
        const filtered = list.filter((p) => p.id !== created.id)
        return { pages: [...filtered, created] }
      })
      toast(`Connected ${created.name || 'Page'}`, 'ok')
      onSaved(created)
    } catch (err) {
      setError(err.missing && err.missing.length
        ? `${err.message} Missing: ${err.missing.join(', ')}.`
        : err.message)
    } finally {
      setSaving(false)
    }
  }

  const missing = result
    ? (result.missing || REQUIRED_PERMISSIONS.filter((name) =>
        !(result.permissions || []).some((p) => (p.permission || p.name) === name && p.granted)))
    : []

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>Connect Facebook Page</h3>
            <p className="muted-sm">Tokens are verified live and encrypted on the server (AES-256-GCM).</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </div>

        <div className="modal-body">
          <form onSubmit={validate}>
            <label className="field-label" htmlFor="page-token-input">Page access token</label>
            <div className="input-with-action">
              <input
                id="page-token-input"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your never-expiring Page access token"
                autoComplete="off"
                spellCheck="false"
              />
              <button
                type="button"
                className="input-inline-btn"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Hide token' : 'Show token'}
              >
                {showToken ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
            <p className="field-help">
              Only the last 4 characters are stored in plain text. Never saved to browser cache.
            </p>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="modal-actions-inline">
              <button type="submit" className="btn btn-primary" disabled={!token.trim() || busy}>
                {busy ? 'Validating with Meta...' : 'Validate token'}
              </button>
            </div>
          </form>

          {result && (
            <div className="validation-box">
              <div className="validation-head">
                <div className="page-identity">
                  {result.page?.picture_url ? (
                    <img className="avatar-sm" src={result.page.picture_url} alt="" />
                  ) : (
                    <div className="avatar-sm avatar-fallback">{getInitials(result.page?.name)}</div>
                  )}
                  <div>
                    <div className="strong-text">{result.page?.name || 'Unknown Page'}</div>
                    {result.page?.id && <div className="muted-xs mono-text">ID {result.page.id}</div>}
                  </div>
                </div>
                <span className={missing.length === 0 ? 'pill pill-ok' : 'pill pill-bad'}>
                  <span className="pill-dot" />
                  {REQUIRED_PERMISSIONS.length - missing.length}/{REQUIRED_PERMISSIONS.length} scopes
                </span>
              </div>

              <PermissionMatrix permissions={result.permissions} />

              {missing.length > 0 ? (
                <div className="alert alert-error">
                  Missing required permissions: {missing.join(', ')}. Grant them in your Meta app and validate again.
                </div>
              ) : (
                <div className="alert alert-ok">All required permissions verified.</div>
              )}

              <div className="modal-foot-inline">
                <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!result.can_save || saving}
                  onClick={save}
                >
                  {saving ? 'Saving...' : 'Save Page'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function PagesView({ pagesQuery, onOpenPosts, onOpenMessenger, toast }) {
  const [showAdd, setShowAdd] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [removing, setRemoving] = useState(null)

  const pages = pagesQuery.data?.pages || null

  const summary = useMemo(() => {
    if (!pages || !pages.length) return { followers: 0, healthy: 0 }
    return pages.reduce((acc, p) => {
      const granted = (p.permissions || []).filter((perm) => perm.granted).length
      return {
        followers: acc.followers + (p.followers || 0),
        healthy: acc.healthy + (granted >= REQUIRED_PERMISSIONS.length ? 1 : 0)
      }
    }, { followers: 0, healthy: 0 })
  }, [pages])

  async function handleRemove(p) {
    setRemoving(p.id)
    try {
      await api.removePage(p.id)
      mutateCache('pages', (prev) => ({
        pages: ((prev && prev.pages) || []).filter((item) => item.id !== p.id)
      }))
      removeCache(`posts:${p.id}`)
      removeCache(`post:${p.id}:`)
      removeCache(`convs:${p.id}`)
      removeCache(`msgs:${p.id}:`)
      setConfirmRemove(null)
      toast(`Removed ${p.name}`, 'ok')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setRemoving(null)
    }
  }

  const prefetchPage = useCallback((pageId) => {
    prefetchQuery(`posts:${pageId}`, () => api.posts(pageId), 45000)
  }, [])

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h1>Connected Pages</h1>
          <p className="view-subtitle">Manage Page connections, review published posts, and monitor token health.</p>
        </div>
        <div className="header-actions">
          <SyncPill
            isValidating={pagesQuery.isValidating}
            updatedAt={pagesQuery.updatedAt}
            onRefresh={pagesQuery.refetch}
          />
          <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}>
            <IconPlus />
            <span>Add Page</span>
          </button>
        </div>
      </div>

      {pagesQuery.error && <div className="alert alert-error">{pagesQuery.error}</div>}

      {pages && pages.length > 0 && (
        <div className="kpi-strip kpi-strip-3">
          <div className="kpi-item">
            <span className="kpi-label">Connected Pages</span>
            <span className="kpi-value tabular">{pages.length}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">Total Followers</span>
            <span className="kpi-value tabular">{summary.followers.toLocaleString()}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">Healthy Tokens</span>
            <span className="kpi-value tabular">{summary.healthy} / {pages.length}</span>
          </div>
        </div>
      )}

      {pagesQuery.isLoading && (
        <div className="page-list">
          {[1, 2].map((n) => (
            <div className="surface-card skeleton-card" key={n}>
              <div className="skel skel-avatar" />
              <div className="grow">
                <div className="skel skel-line w-40" />
                <div className="skel skel-line w-65" />
                <div className="skel skel-line w-30" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!pagesQuery.isLoading && pages && pages.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon"><IconPages /></div>
          <h3>No Facebook Pages connected</h3>
          <p className="muted-sm">Connect your Page using a valid Page access token to view posts and Messenger threads.</p>
          <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}>
            <IconPlus />
            <span>Connect your first Page</span>
          </button>
        </div>
      )}

      {pages && pages.length > 0 && (
        <div className="page-list">
          {pages.map((p) => {
            const grantedCount = (p.permissions || []).filter((perm) => perm.granted).length
            const allGranted = grantedCount >= REQUIRED_PERMISSIONS.length
            return (
              <div
                className="surface-card page-row-card"
                key={p.id}
                onMouseEnter={() => prefetchPage(p.id)}
              >
                <div className="page-row-main">
                  {p.picture_url ? (
                    <img className="avatar-lg" src={p.picture_url} alt="" />
                  ) : (
                    <div className="avatar-lg avatar-fallback">{getInitials(p.name)}</div>
                  )}
                  <div className="grow min-w-0">
                    <div className="page-title-row">
                      <span className="page-title">{p.name}</span>
                      <span className={allGranted ? 'pill pill-ok' : 'pill pill-warn'}>
                        <span className="pill-dot" />
                        {grantedCount}/{REQUIRED_PERMISSIONS.length} scopes
                      </span>
                    </div>
                    <div className="meta-line">
                      <span>{p.category || 'Facebook Page'}</span>
                      {p.followers > 0 && <span className="tabular">{p.followers.toLocaleString()} followers</span>}
                      <span className="mono-text">ID {p.id}</span>
                      {p.token_last4 && <span className="mono-text">Token ...{p.token_last4}</span>}
                    </div>
                    {p.last_checked_at && (
                      <div className="muted-xs">Verified {formatDate(p.last_checked_at)}</div>
                    )}
                  </div>
                </div>

                <div className="page-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onOpenPosts(p)}
                  >
                    Manage posts
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenMessenger(p)}
                  >
                    Inbox
                  </button>
                  {confirmRemove === p.id ? (
                    <div className="confirm-inline">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={removing === p.id}
                        onClick={() => handleRemove(p)}
                      >
                        {removing === p.id ? 'Removing...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmRemove(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm danger-hover"
                      onClick={() => setConfirmRemove(p.id)}
                      title="Remove Page"
                      aria-label={`Remove ${p.name}`}
                    >
                      <IconTrash />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showAdd && (
        <AddPageModal
          onClose={() => setShowAdd(false)}
          onSaved={() => {
            setShowAdd(false)
            pagesQuery.refetch()
          }}
          toast={toast}
        />
      )}
    </div>
  )
}

function CreatePostModal({ page, onClose, onPublished, toast }) {
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const [step, setStep] = useState('compose')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function publish() {
    setError('')
    setBusy(true)
    try {
      const data = await api.publish(page.id, message.trim(), link.trim())
      if (data.post) {
        mutateCache(`posts:${page.id}`, (prev) => {
          const existing = (prev && prev.posts) || []
          const filtered = existing.filter((item) => item.id !== data.post.id)
          return { ...(prev || {}), posts: [data.post, ...filtered] }
        })
      }
      toast(`Published to ${page.name}`, 'ok')
      onPublished(data.post)
    } catch (err) {
      setError(err.message)
      setStep('compose')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{step === 'compose' ? 'New Page Post' : 'Confirm Publication'}</h3>
            <p className="muted-sm">Publishing to {page.name}. Posts only go live when explicitly confirmed.</p>
          </div>
          <button type="button" className="icon-btn" onClick={() => !busy && onClose()} aria-label="Close">
            <IconX />
          </button>
        </div>

        <div className="modal-body">
          {step === 'compose' ? (
            <>
              <label className="field-label" htmlFor="post-message">Post content</label>
              <textarea
                id="post-message"
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                placeholder="Write the message to publish on your Facebook Page..."
                autoFocus
              />
              <div className="char-counter tabular">{message.length} / 2000</div>

              <label className="field-label" htmlFor="post-link">Attachment link (optional)</label>
              <div className="input-icon-wrap">
                <IconLink className="input-leading-icon" />
                <input
                  id="post-link"
                  type="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://example.com/product"
                />
              </div>

              {error && <div className="alert alert-error">{error}</div>}

              <div className="modal-foot-inline">
                <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!message.trim()}
                  onClick={() => { setError(''); setStep('confirm') }}
                >
                  Review post
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="preview-card">
                <div className="preview-author">
                  {page.picture_url ? (
                    <img className="avatar-sm" src={page.picture_url} alt="" />
                  ) : (
                    <div className="avatar-sm avatar-fallback">{getInitials(page.name)}</div>
                  )}
                  <div>
                    <div className="strong-text">{page.name}</div>
                    <div className="muted-xs">Publishing immediately</div>
                  </div>
                </div>
                <div className="preview-body">{message.trim()}</div>
                {link.trim() && <div className="preview-link">{link.trim()}</div>}
              </div>

              {error && <div className="alert alert-error">{error}</div>}

              <div className="modal-foot-inline">
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setStep('compose')}>
                  Back to edit
                </button>
                <button type="button" className="btn btn-accent" disabled={busy} onClick={publish}>
                  <IconCheck />
                  <span>{busy ? 'Publishing...' : 'Publish now'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function PostsView({ page, onBack, onOpenPost, toast }) {
  const [search, setSearch] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)

  const fetcher = useCallback(() => api.posts(page.id), [page.id])
  const postsQuery = useCachedQuery(`posts:${page.id}`, fetcher, {
    staleTime: 45000,
    maxAge: 6 * 3600 * 1000
  })

  const posts = postsQuery.data?.posts || []
  const note = postsQuery.data?.note || ''

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return posts
    return posts.filter((p) => (p.message || '').toLowerCase().includes(q) || (p.id || '').includes(q))
  }, [posts, search])

  const totals = useMemo(() => {
    return posts.reduce((acc, p) => ({
      likes: acc.likes + (p.likes || 0),
      comments: acc.comments + (p.comments || 0),
      shares: acc.shares + (p.shares || 0)
    }), { likes: 0, comments: 0, shares: 0 })
  }, [posts])

  const prefetchDetail = useCallback((postId) => {
    prefetchQuery(`post:${page.id}:${postId}`, () => api.postDetail(page.id, postId), 60000)
  }, [page.id])

  return (
    <div className="view-container">
      <div className="breadcrumb-row">
        <button type="button" className="btn-link" onClick={onBack}>
          <IconArrowLeft />
          <span>All Pages</span>
        </button>
      </div>

      <div className="view-header">
        <div className="page-identity">
          {page.picture_url ? (
            <img className="avatar-md" src={page.picture_url} alt="" />
          ) : (
            <div className="avatar-md avatar-fallback">{getInitials(page.name)}</div>
          )}
          <div>
            <h1>{page.name}</h1>
            <p className="view-subtitle">Published posts and engagement overview</p>
          </div>
        </div>
        <div className="header-actions">
          <SyncPill
            isValidating={postsQuery.isValidating}
            updatedAt={postsQuery.updatedAt}
            onRefresh={postsQuery.refetch}
          />
          <button type="button" className="btn btn-primary" onClick={() => setComposerOpen(true)}>
            <IconPlus />
            <span>New post</span>
          </button>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi-item">
          <div className="kpi-top">
            <span className="kpi-label">Loaded Posts</span>
            <IconFeed className="kpi-icon" />
          </div>
          <span className="kpi-value tabular">{postsQuery.isLoading ? '-' : posts.length}</span>
        </div>
        <div className="kpi-item">
          <div className="kpi-top">
            <span className="kpi-label">Total Likes</span>
            <IconHeart className="kpi-icon" />
          </div>
          <span className="kpi-value tabular">{postsQuery.isLoading ? '-' : totals.likes.toLocaleString()}</span>
        </div>
        <div className="kpi-item">
          <div className="kpi-top">
            <span className="kpi-label">Comments</span>
            <IconChat className="kpi-icon" />
          </div>
          <span className="kpi-value tabular">{postsQuery.isLoading ? '-' : totals.comments.toLocaleString()}</span>
        </div>
        <div className="kpi-item">
          <div className="kpi-top">
            <span className="kpi-label">Shares</span>
            <IconShare className="kpi-icon" />
          </div>
          <span className="kpi-value tabular">{postsQuery.isLoading ? '-' : totals.shares.toLocaleString()}</span>
        </div>
      </div>

      {postsQuery.error && <div className="alert alert-error">{postsQuery.error}</div>}
      {note && <div className="alert alert-info">{note}</div>}

      <div className="toolbar-row">
        <div className="input-icon-wrap search-field">
          <IconSearch className="input-leading-icon" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter posts by text or ID..."
          />
        </div>
        {search && (
          <span className="muted-xs tabular">{filteredPosts.length} of {posts.length} shown</span>
        )}
      </div>

      {postsQuery.isLoading && (
        <div className="post-feed">
          {[1, 2, 3].map((n) => (
            <div className="surface-card skeleton-card" key={n}>
              <div className="skel skel-thumb" />
              <div className="grow">
                <div className="skel skel-line w-30" />
                <div className="skel skel-line w-85" />
                <div className="skel skel-line w-65" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!postsQuery.isLoading && filteredPosts.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon"><IconFeed /></div>
          <h3>{search ? 'No matching posts' : 'No posts published yet'}</h3>
          <p className="muted-sm">
            {search
              ? 'Try clearing your search filter.'
              : 'Create your first post for this Page using the button above.'}
          </p>
        </div>
      )}

      {!postsQuery.isLoading && filteredPosts.length > 0 && (
        <div className="post-feed">
          {filteredPosts.map((p) => (
            <article
              key={p.id}
              className="surface-card post-item"
              onClick={() => onOpenPost(p)}
              onMouseEnter={() => prefetchDetail(p.id)}
            >
              {p.picture_url && (
                <img className="post-thumb" src={p.picture_url} alt="" loading="lazy" />
              )}
              <div className="grow min-w-0">
                <div className="post-item-head">
                  <span className="muted-xs tabular">{formatDate(p.created_time)}</span>
                  {p.permalink_url && (
                    <a
                      className="btn-link-subtle"
                      href={p.permalink_url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span>Facebook</span>
                      <IconExternal />
                    </a>
                  )}
                </div>
                <p className="post-excerpt">{p.message || '(No caption text)'}</p>
                <div className="post-metrics tabular">
                  <span className="metric-chip"><IconHeart /> {p.likes}</span>
                  <span className="metric-chip"><IconChat /> {p.comments}</span>
                  <span className="metric-chip"><IconShare /> {p.shares}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {composerOpen && (
        <CreatePostModal
          page={page}
          onClose={() => setComposerOpen(false)}
          onPublished={() => setComposerOpen(false)}
          toast={toast}
        />
      )}
    </div>
  )
}

export function PostDetailView({ page, postId, initialPost, onBack }) {
  const fetcher = useCallback(() => api.postDetail(page.id, postId), [page.id, postId])
  const detailQuery = useCachedQuery(`post:${page.id}:${postId}`, fetcher, {
    staleTime: 60000,
    maxAge: 6 * 3600 * 1000
  })

  const post = detailQuery.data?.post || initialPost || null
  const comments = detailQuery.data?.comments || []
  const note = detailQuery.data?.note || ''

  return (
    <div className="view-container">
      <div className="breadcrumb-row">
        <button type="button" className="btn-link" onClick={onBack}>
          <IconArrowLeft />
          <span>Back to {page.name} posts</span>
        </button>
        <SyncPill
          isValidating={detailQuery.isValidating}
          updatedAt={detailQuery.updatedAt}
          onRefresh={detailQuery.refetch}
        />
      </div>

      {detailQuery.error && <div className="alert alert-error">{detailQuery.error}</div>}

      {!post && detailQuery.isLoading ? (
        <div className="surface-card">
          <div className="skel skel-line w-30" />
          <div className="skel skel-line w-85" />
          <div className="skel skel-line w-65" />
        </div>
      ) : post ? (
        <div className="detail-grid">
          <div className="surface-card detail-main">
            <div className="detail-meta-row">
              <div className="page-identity">
                {page.picture_url ? (
                  <img className="avatar-sm" src={page.picture_url} alt="" />
                ) : (
                  <div className="avatar-sm avatar-fallback">{getInitials(page.name)}</div>
                )}
                <div>
                  <div className="strong-text">{page.name}</div>
                  <div className="muted-xs tabular">{formatDate(post.created_time)}</div>
                </div>
              </div>
              {post.permalink_url && (
                <a className="btn btn-secondary btn-sm" href={post.permalink_url} target="_blank" rel="noreferrer">
                  <span>Open on Facebook</span>
                  <IconExternal />
                </a>
              )}
            </div>

            <div className="detail-body">{post.message || '(No caption text)'}</div>

            {post.picture_url && (
              <div className="detail-media">
                <img src={post.picture_url} alt="" />
              </div>
            )}

            <div className="kpi-strip compact">
              <div className="kpi-item">
                <span className="kpi-label">Likes</span>
                <span className="kpi-value tabular">{post.likes || 0}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">Comments</span>
                <span className="kpi-value tabular">{post.comments || 0}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">Shares</span>
                <span className="kpi-value tabular">{post.shares || 0}</span>
              </div>
              <div className="kpi-item">
                <span className="kpi-label">Reactions</span>
                <span className="kpi-value tabular">{post.reactions || 0}</span>
              </div>
            </div>
          </div>

          <div className="surface-card detail-comments">
            <div className="card-section-head">
              <h3>Recent comments</h3>
              <span className="muted-xs tabular">{comments.length} loaded</span>
            </div>

            {note && <div className="alert alert-info">{note}</div>}

            {detailQuery.isLoading && !detailQuery.data && (
              <div className="muted-sm">Loading comments...</div>
            )}

            {!detailQuery.isLoading && comments.length === 0 && (
              <p className="muted-sm">No comments available for this post.</p>
            )}

            <div className="comment-list">
              {comments.map((c, idx) => (
                <div className="comment-item" key={idx}>
                  <div className="comment-head">
                    <span className="strong-text">{c.name || 'Facebook User'}</span>
                    <span className="muted-xs tabular">{formatDate(c.created_time)}</span>
                  </div>
                  <div className="comment-text">{c.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
