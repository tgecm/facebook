import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import {
  clearSessionHint,
  clearUserCache,
  getSessionHint,
  setCacheUser,
  setSessionHint,
  subscribeAuthReset,
  useCachedQuery
} from './cache.js'
import { IconCheck, IconLogout, IconX } from './icons.jsx'
import { ConnectPanel, getInitials, LoginView, MessengerView, WebhookBar } from './components/WorkspaceViews.jsx'

export default function App() {
  const initialHint = useMemo(() => {
    const user = getSessionHint()
    if (user) setCacheUser(user)
    return user
  }, [])

  const [user, setUser] = useState(initialHint)
  const [checking, setChecking] = useState(!initialHint)
  const [activePageId, setActivePageId] = useState('')
  const [toasts, setToasts] = useState([])

  const toast = useCallback((message, tone = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3600)
  }, [])

  useEffect(() => {
    let alive = true
    api.me()
      .then((d) => {
        if (!alive) return
        setCacheUser(d.email)
        setSessionHint(d.email)
        setUser(d.email)
      })
      .catch(() => {
        if (!alive) return
        clearSessionHint()
        setUser(null)
      })
      .finally(() => {
        if (alive) setChecking(false)
      })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    return subscribeAuthReset(() => {
      setUser(null)
      setActivePageId('')
    })
  }, [])

  const pagesFetcher = useCallback(() => api.pages(), [])
  const pagesQuery = useCachedQuery('pages', pagesFetcher, {
    staleTime: 60000,
    maxAge: 24 * 3600 * 1000,
    enabled: Boolean(user)
  })
  const pages = pagesQuery.data?.pages || []
  const activePage = pages.find((p) => p.id === activePageId) || null

  async function handleLogout() {
    await api.logout().catch(() => {})
    clearSessionHint()
    clearUserCache()
    setUser(null)
    setActivePageId('')
  }

  if (checking) {
    return (
      <div className="boot-screen">
        <div className="boot-spinner" />
      </div>
    )
  }

  if (!user) {
    return <LoginView onSuccess={(u) => setUser(u)} />
  }

  return (
    <div className="simple-shell">
      <header className="simple-header">
        <div className="brand-lockup">
          <div className="brand-mark">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2.5L21 21h-3.6l-1.9-4.6H8.5L6.6 21H3L12 2.5zm0 7.1l-2.4 5.8h4.8L12 9.6z" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="brand-title">Agent Console</div>
            <div className="brand-sub">Messenger support chat</div>
          </div>
        </div>

        <div className="simple-header-actions">
          {activePage && (
            <>
              <span className="topbar-page-pill" title={`Page ID ${activePage.id}`}>
                <span className="live-dot" />
                <span className="topbar-page-name">{activePage.name}</span>
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActivePageId('')}
              >
                Switch Page
              </button>
            </>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
          >
            <IconLogout />
          </button>
        </div>
      </header>

      <main className="simple-main">
        {!activePage ? (
          <div className="view-container">
            <div className="view-header">
              <div>
                <h1>Select a Page</h1>
                <p className="view-subtitle">Pages you manage</p>
              </div>
            </div>

            {pagesQuery.error && <div className="alert alert-error">{pagesQuery.error}</div>}
            {pagesQuery.isLoading && <div className="muted-sm">Loading Pages...</div>}
            {!pagesQuery.isLoading && pages.length === 0 && !pagesQuery.error && (
              <div className="empty-state">
                <h3>No Pages connected</h3>
                <p className="muted-sm">No Page is connected to this console yet.</p>
              </div>
            )}

            <ConnectPanel
              toast={toast}
              onConnected={async (page) => {
                await pagesQuery.refetch()
                setActivePageId(page.id)
              }}
            />

            <div className="page-select-list">
              {pages.map((p) => (
                <div key={p.id} className="page-select-row">
                  <button
                    type="button"
                    className="page-select-item grow"
                    onClick={() => setActivePageId(p.id)}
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
                    <span className="muted-sm">Open chat</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm page-disconnect-btn"
                    onClick={async () => {
                      if (!window.confirm(`Disconnect ${p.name} from this console? Its stored token will be removed. You can connect it again anytime.`)) return
                      try {
                        await api.disconnectPage(p.id)
                        toast(`${p.name} disconnected.`)
                        await pagesQuery.refetch()
                      } catch (err) {
                        toast(err.message, 'error')
                      }
                    }}
                  >
                    Disconnect
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <WebhookBar pageId={activePage.id} toast={toast} />
            <MessengerView
              pages={pages}
              activePageId={activePage.id}
              onSelectPage={setActivePageId}
              toast={toast}
            />
          </>
        )}
      </main>

      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item toast-${t.tone}`}>
              <span className="toast-icon">
                {t.tone === 'ok' ? <IconCheck /> : <IconX />}
              </span>
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
