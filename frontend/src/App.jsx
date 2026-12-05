import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import {
  clearSessionHint,
  clearUserCache,
  getCached,
  getSavedActivePageId,
  getSessionHint,
  prefetchQuery,
  setCacheUser,
  setSavedActivePageId,
  setSessionHint,
  subscribeAuthReset,
  useCachedQuery
} from './cache.js'
import {
  IconChat,
  IconCheck,
  IconFeed,
  IconLogout,
  IconMenu,
  IconPages,
  IconShield,
  IconSliders,
  IconX
} from './icons.jsx'
import { getInitials, PagesView, PostDetailView, PostsView } from './components/PagesAndPosts.jsx'
import { LoginView, MessengerView, PermissionsView, PromptsView } from './components/WorkspaceViews.jsx'

function parseHash() {
  const raw = (window.location.hash || '#/pages').replace(/^#\/?/, '')
  const parts = raw.split('/').filter(Boolean).map(decodeURIComponent)
  if (parts[0] === 'pages' && parts[1] && parts[2] === 'posts' && parts[3]) {
    return { view: 'post-detail', pageId: parts[1], postId: parts[3] }
  }
  if (parts[0] === 'pages' && parts[1] && parts[2] === 'posts') {
    return { view: 'posts', pageId: parts[1] }
  }
  if (parts[0] === 'messenger') {
    return { view: 'messenger', pageId: parts[1] || '', convId: parts[2] || '' }
  }
  if (parts[0] === 'permissions') return { view: 'permissions' }
  if (parts[0] === 'prompts') return { view: 'prompts' }
  return { view: 'pages' }
}

function navigateHash(path) {
  const target = `#/${path.replace(/^\/+/, '')}`
  if (window.location.hash !== target) {
    window.location.hash = target
  }
}

export default function App() {
  const initialHint = useMemo(() => {
    const email = getSessionHint()
    if (email) setCacheUser(email)
    return email
  }, [])

  const [user, setUser] = useState(initialHint)
  const [checking, setChecking] = useState(!initialHint)
  const [route, setRoute] = useState(parseHash)
  const [activePageId, setActivePageId] = useState(() => getSavedActivePageId())
  const [selectedPostCache, setSelectedPostCache] = useState(null)
  const [mobileMenu, setMobileMenu] = useState(false)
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
      setSelectedPostCache(null)
    })
  }, [])

  useEffect(() => {
    function onHashChange() {
      setRoute(parseHash())
      setMobileMenu(false)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const pagesFetcher = useCallback(() => api.pages(), [])
  const pagesQuery = useCachedQuery('pages', pagesFetcher, {
    staleTime: 60000,
    maxAge: 24 * 3600 * 1000,
    enabled: Boolean(user)
  })

  const pages = pagesQuery.data?.pages || []

  useEffect(() => {
    if (!pages.length) return
    const validCurrent = pages.some((p) => p.id === activePageId)
    if (!validCurrent) {
      const nextId = route.pageId && pages.some((p) => p.id === route.pageId)
        ? route.pageId
        : pages[0].id
      setActivePageId(nextId)
      setSavedActivePageId(nextId)
    }
  }, [pages, activePageId, route.pageId])

  const selectActivePage = useCallback((pid) => {
    setActivePageId(pid)
    setSavedActivePageId(pid)
  }, [])

  const routePage = useMemo(() => {
    const pid = route.pageId || activePageId
    return pages.find((p) => p.id === pid) || pages[0] || null
  }, [pages, route.pageId, activePageId])

  const resolvedPost = useMemo(() => {
    if (route.view !== 'post-detail') return null
    if (selectedPostCache && selectedPostCache.id === route.postId) return selectedPostCache
    const cachedPosts = getCached(`posts:${route.pageId}`)?.data?.posts || []
    return cachedPosts.find((p) => p.id === route.postId) || null
  }, [route, selectedPostCache])

  async function handleLogout() {
    await api.logout().catch(() => {})
    clearSessionHint()
    clearUserCache()
    setUser(null)
    setActivePageId('')
    setSelectedPostCache(null)
    navigateHash('pages')
  }

  function handleNavClick(id) {
    setMobileMenu(false)
    if (id === 'posts') {
      const targetPage = routePage || pages[0]
      if (targetPage) {
        selectActivePage(targetPage.id)
        navigateHash(`pages/${targetPage.id}/posts`)
      } else {
        navigateHash('pages')
      }
      return
    }
    if (id === 'messenger') {
      const targetPage = routePage || pages[0]
      navigateHash(targetPage ? `messenger/${targetPage.id}` : 'messenger')
      return
    }
    navigateHash(id)
  }

  function handleNavHover(id) {
    const pid = (routePage || pages[0])?.id
    if (id === 'posts' && pid) {
      prefetchQuery(`posts:${pid}`, () => api.posts(pid), 45000)
    } else if (id === 'messenger' && pid) {
      prefetchQuery(`convs:${pid}`, () => api.conversations(pid), 20000)
    } else if (id === 'prompts') {
      prefetchQuery('prompts', () => api.getPrompts(), 300000)
    }
  }

  if (checking) {
    return (
      <div className="boot-screen">
        <div className="boot-spinner" />
      </div>
    )
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={(email) => {
          setUser(email)
          setActivePageId(getSavedActivePageId())
        }}
      />
    )
  }

  const workspaceNav = [
    { id: 'pages', label: 'Pages', icon: IconPages, badge: pages.length || null },
    { id: 'posts', label: 'Posts & Feed', icon: IconFeed },
    { id: 'messenger', label: 'Messenger', icon: IconChat }
  ]

  const configNav = [
    { id: 'permissions', label: 'Permissions', icon: IconShield },
    { id: 'prompts', label: 'AI Prompts', icon: IconSliders }
  ]

  const isNavActive = (id) => {
    if (id === 'posts') return route.view === 'posts' || route.view === 'post-detail'
    return route.view === id
  }

  const topTitleMap = {
    pages: 'Pages',
    posts: 'Posts & Feed',
    'post-detail': 'Post Inspector',
    messenger: 'Messenger Inbox',
    permissions: 'Permissions & Token Health',
    prompts: 'AI Prompts'
  }

  const renderNavGroup = (items) => items.map((item) => {
    const Icon = item.icon
    const active = isNavActive(item.id)
    return (
      <button
        key={item.id}
        type="button"
        className={active ? 'nav-btn active' : 'nav-btn'}
        onClick={() => handleNavClick(item.id)}
        onMouseEnter={() => handleNavHover(item.id)}
      >
        <Icon className="nav-icon" />
        <span className="grow">{item.label}</span>
        {item.badge != null && <span className="nav-count">{item.badge}</span>}
      </button>
    )
  })

  return (
    <div className="app-shell">
      {mobileMenu && <div className="sidebar-backdrop" onClick={() => setMobileMenu(false)} />}

      <aside className={mobileMenu ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-top">
          <div className="brand-lockup" onClick={() => navigateHash('pages')}>
            <div className="brand-mark">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.7v3h2.5V21h3.3z" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="brand-title">Page Console</div>
              <div className="brand-sub">Meta Graph v27.0</div>
            </div>
          </div>

          {pages.length > 0 && (
            <div className="workspace-switcher">
              <label className="switcher-label" htmlFor="sidebar-page-select">Active Page</label>
              <div className="switcher-select-wrap">
                {routePage?.picture_url ? (
                  <img className="switcher-avatar" src={routePage.picture_url} alt="" />
                ) : (
                  <span className="switcher-avatar switcher-avatar-fb">{getInitials(routePage?.name)}</span>
                )}
                <select
                  id="sidebar-page-select"
                  value={activePageId || pages[0].id}
                  onChange={(e) => {
                    const pid = e.target.value
                    selectActivePage(pid)
                    if (route.view === 'posts' || route.view === 'post-detail') {
                      navigateHash(`pages/${pid}/posts`)
                    } else if (route.view === 'messenger') {
                      navigateHash(`messenger/${pid}`)
                    }
                  }}
                >
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="nav-section">
            <div className="nav-section-label">Workspace</div>
            <nav className="sidebar-nav" aria-label="Workspace navigation">
              {renderNavGroup(workspaceNav)}
            </nav>
          </div>

          <div className="nav-section">
            <div className="nav-section-label">Configuration</div>
            <nav className="sidebar-nav" aria-label="Configuration navigation">
              {renderNavGroup(configNav)}
            </nav>
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="compliance-note">
            Posts publish only on explicit owner action.
          </div>
          <div className="account-row">
            <div className="avatar-xs avatar-fallback">{getInitials(user)}</div>
            <div className="account-info">
              <div className="account-email" title={user}>{user}</div>
              <div className="account-role">Administrator</div>
            </div>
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
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only-btn"
              onClick={() => setMobileMenu((v) => !v)}
              aria-label="Toggle navigation"
            >
              {mobileMenu ? <IconX /> : <IconMenu />}
            </button>
            <div className="topbar-crumb">
              <span className="topbar-root">Console</span>
              <span className="topbar-sep">/</span>
              <span className="topbar-current">{topTitleMap[route.view] || 'Pages'}</span>
            </div>
          </div>

          <div className="topbar-right">
            {routePage && (
              <div className="topbar-page-pill" title={`Page ID ${routePage.id}`}>
                <span className="live-dot" />
                <span className="topbar-page-name">{routePage.name}</span>
              </div>
            )}
          </div>
        </header>

        <main className="workspace-main">
          {route.view === 'pages' && (
            <PagesView
              pagesQuery={pagesQuery}
              onOpenPosts={(p) => {
                selectActivePage(p.id)
                navigateHash(`pages/${p.id}/posts`)
              }}
              onOpenMessenger={(p) => {
                selectActivePage(p.id)
                navigateHash(`messenger/${p.id}`)
              }}
              toast={toast}
            />
          )}

          {route.view === 'posts' && (
            routePage ? (
              <PostsView
                page={routePage}
                onBack={() => navigateHash('pages')}
                onOpenPost={(p) => {
                  setSelectedPostCache(p)
                  navigateHash(`pages/${routePage.id}/posts/${p.id}`)
                }}
                toast={toast}
              />
            ) : (
              <PagesView
                pagesQuery={pagesQuery}
                onOpenPosts={(p) => {
                  selectActivePage(p.id)
                  navigateHash(`pages/${p.id}/posts`)
                }}
                onOpenMessenger={(p) => {
                  selectActivePage(p.id)
                  navigateHash(`messenger/${p.id}`)
                }}
                toast={toast}
              />
            )
          )}

          {route.view === 'post-detail' && routePage && (
            <PostDetailView
              page={routePage}
              postId={route.postId}
              initialPost={resolvedPost}
              onBack={() => navigateHash(`pages/${routePage.id}/posts`)}
            />
          )}

          {route.view === 'messenger' && (
            <MessengerView
              pages={pages}
              activePageId={route.pageId || activePageId}
              initialConvId={route.convId || ''}
              onSelectPage={(pid) => {
                selectActivePage(pid)
                navigateHash(`messenger/${pid}`)
              }}
              onConvRouteChange={(pid, cid) => {
                navigateHash(`messenger/${pid}/${encodeURIComponent(cid)}`)
              }}
              toast={toast}
            />
          )}

          {route.view === 'permissions' && (
            <PermissionsView
              pagesQuery={pagesQuery}
              onGoToPages={() => navigateHash('pages')}
              toast={toast}
            />
          )}

          {route.view === 'prompts' && <PromptsView toast={toast} />}
        </main>
      </div>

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
