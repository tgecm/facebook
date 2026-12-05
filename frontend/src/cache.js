import { useCallback, useEffect, useState } from 'react'

const CACHE_VERSION = 'fb_dash_v2'
const SESSION_KEY = `${CACHE_VERSION}:session_hint`
const UI_PAGE_KEY = `${CACHE_VERSION}:active_page`
const SESSION_MAX_AGE = 12 * 3600 * 1000

let currentUserScope = 'anon'

const memoryCache = new Map()
const statusMap = new Map()
const inFlight = new Map()
const listeners = new Map()
const authResetListeners = new Set()

function hashScope(email) {
  if (!email) return 'anon'
  const clean = String(email).trim().toLowerCase()
  let h = 2166136261
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `u_${(h >>> 0).toString(36)}`
}

function makeFullKey(key) {
  return `${CACHE_VERSION}:${currentUserScope}:${key}`
}

function notify(fullKey) {
  const subs = listeners.get(fullKey)
  if (!subs) return
  subs.forEach((cb) => cb())
}

function subscribe(fullKey, cb) {
  let subs = listeners.get(fullKey)
  if (!subs) {
    subs = new Set()
    listeners.set(fullKey, subs)
  }
  subs.add(cb)
  return () => {
    subs.delete(cb)
    if (subs.size === 0) listeners.delete(fullKey)
  }
}

export function subscribeAuthReset(cb) {
  authResetListeners.add(cb)
  return () => authResetListeners.delete(cb)
}

export function emitAuthReset() {
  clearSessionHint()
  clearUserCache()
  authResetListeners.forEach((cb) => cb())
}

export function getSessionHint() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !parsed.email || !parsed.savedAt) return null
    if (Date.now() - parsed.savedAt > SESSION_MAX_AGE) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    return parsed.email
  } catch {
    return null
  }
}

export function setSessionHint(email) {
  try {
    if (!email) {
      localStorage.removeItem(SESSION_KEY)
      return
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify({ email, savedAt: Date.now() }))
  } catch {
    // ignore storage failures
  }
}

export function clearSessionHint() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // ignore
  }
}

export function getSavedActivePageId() {
  try {
    return localStorage.getItem(`${UI_PAGE_KEY}:${currentUserScope}`) || ''
  } catch {
    return ''
  }
}

export function setSavedActivePageId(pageId) {
  try {
    const k = `${UI_PAGE_KEY}:${currentUserScope}`
    if (pageId) localStorage.setItem(k, pageId)
    else localStorage.removeItem(k)
  } catch {
    // ignore
  }
}

export function setCacheUser(email) {
  const nextScope = hashScope(email)
  if (nextScope === currentUserScope) return
  currentUserScope = nextScope
  memoryCache.clear()
  statusMap.clear()
  inFlight.clear()
  purgeLegacyVersions()
}

function purgeLegacyVersions() {
  try {
    const toRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('fb_dash_') && !k.startsWith(CACHE_VERSION + ':')) {
        toRemove.push(k)
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k))
  } catch {
    // ignore
  }
}

export function clearUserCache() {
  const prefix = `${CACHE_VERSION}:${currentUserScope}:`
  memoryCache.clear()
  statusMap.clear()
  inFlight.clear()
  try {
    const toRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && (k.startsWith(prefix) || k.startsWith(`${UI_PAGE_KEY}:${currentUserScope}`))) {
        toRemove.push(k)
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k))
  } catch {
    // ignore
  }
}

function evictOldestEntries() {
  try {
    const prefix = `${CACHE_VERSION}:${currentUserScope}:`
    const items = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(prefix)) continue
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || '{}')
        items.push({ key: k, updatedAt: parsed.updatedAt || 0 })
      } catch {
        items.push({ key: k, updatedAt: 0 })
      }
    }
    items.sort((a, b) => a.updatedAt - b.updatedAt)
    const dropCount = Math.max(3, Math.ceil(items.length * 0.35))
    items.slice(0, dropCount).forEach((item) => {
      localStorage.removeItem(item.key)
      memoryCache.delete(item.key)
    })
  } catch {
    // ignore
  }
}

function persistEntry(fullKey, entry) {
  const serialized = JSON.stringify(entry)
  try {
    localStorage.setItem(fullKey, serialized)
  } catch {
    evictOldestEntries()
    try {
      localStorage.setItem(fullKey, serialized)
    } catch {
      // memory cache still holds the entry
    }
  }
}

function readEntry(fullKey, maxAge) {
  let entry = memoryCache.get(fullKey)
  if (!entry) {
    try {
      const raw = localStorage.getItem(fullKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed.updatedAt === 'number' && 'data' in parsed) {
          entry = parsed
          memoryCache.set(fullKey, entry)
        }
      }
    } catch {
      try { localStorage.removeItem(fullKey) } catch {}
    }
  }
  if (!entry) return null
  if (maxAge && entry.updatedAt > 0 && Date.now() - entry.updatedAt > maxAge) {
    memoryCache.delete(fullKey)
    try { localStorage.removeItem(fullKey) } catch {}
    return null
  }
  return entry
}

export function getCached(key, maxAge) {
  if (!key) return null
  return readEntry(makeFullKey(key), maxAge)
}

export function setCached(key, data) {
  if (!key) return
  const fullKey = makeFullKey(key)
  const entry = { data, updatedAt: Date.now() }
  memoryCache.set(fullKey, entry)
  persistEntry(fullKey, entry)
  statusMap.set(fullKey, { validating: false, error: '' })
  notify(fullKey)
}

export function mutateCache(key, updater) {
  if (!key) return
  const fullKey = makeFullKey(key)
  const prev = readEntry(fullKey)
  const nextData = typeof updater === 'function' ? updater(prev ? prev.data : undefined) : updater
  if (nextData === undefined) return
  const entry = { data: nextData, updatedAt: Date.now() }
  memoryCache.set(fullKey, entry)
  persistEntry(fullKey, entry)
  notify(fullKey)
}

export function invalidateCache(prefix) {
  const fullPrefix = makeFullKey(prefix)
  for (const [k, entry] of memoryCache.entries()) {
    if (k === fullPrefix || k.startsWith(fullPrefix)) {
      const stale = { ...entry, updatedAt: 0 }
      memoryCache.set(k, stale)
      persistEntry(k, stale)
      notify(k)
    }
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || (!k.startsWith(fullPrefix) && k !== fullPrefix)) continue
      if (memoryCache.has(k)) continue
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || '{}')
        if ('data' in parsed) {
          parsed.updatedAt = 0
          localStorage.setItem(k, JSON.stringify(parsed))
        }
      } catch {}
    }
  } catch {}
}

export function removeCache(prefix) {
  const fullPrefix = makeFullKey(prefix)
  for (const k of Array.from(memoryCache.keys())) {
    if (k === fullPrefix || k.startsWith(fullPrefix)) {
      memoryCache.delete(k)
      statusMap.delete(k)
      notify(k)
    }
  }
  try {
    const toRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && (k === fullPrefix || k.startsWith(fullPrefix))) toRemove.push(k)
    }
    toRemove.forEach((k) => localStorage.removeItem(k))
  } catch {}
}

function runFetch(fullKey, fetcher) {
  const existing = inFlight.get(fullKey)
  if (existing) return existing

  const prevStatus = statusMap.get(fullKey) || { validating: false, error: '' }
  statusMap.set(fullKey, { ...prevStatus, validating: true, error: '' })
  notify(fullKey)

  const promise = Promise.resolve()
    .then(() => fetcher())
    .then((data) => {
      const entry = { data, updatedAt: Date.now() }
      memoryCache.set(fullKey, entry)
      persistEntry(fullKey, entry)
      statusMap.set(fullKey, { validating: false, error: '' })
      inFlight.delete(fullKey)
      notify(fullKey)
      return data
    })
    .catch((err) => {
      statusMap.set(fullKey, {
        validating: false,
        error: err && err.message ? err.message : 'Request failed.'
      })
      inFlight.delete(fullKey)
      notify(fullKey)
      throw err
    })

  inFlight.set(fullKey, promise)
  return promise
}

export function prefetchQuery(key, fetcher, staleTime = 30000) {
  if (!key) return
  const fullKey = makeFullKey(key)
  const entry = readEntry(fullKey)
  if (entry && entry.updatedAt > 0 && Date.now() - entry.updatedAt < staleTime) {
    return
  }
  runFetch(fullKey, fetcher).catch(() => {})
}

export function useCachedQuery(key, fetcher, options = {}) {
  const {
    staleTime = 45000,
    maxAge = 6 * 3600 * 1000,
    enabled = true
  } = options

  const fullKey = enabled && key ? makeFullKey(key) : null
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!fullKey) return
    return subscribe(fullKey, () => setTick((t) => t + 1))
  }, [fullKey])

  useEffect(() => {
    if (!fullKey) return
    const entry = readEntry(fullKey, maxAge)
    const isFresh = entry && entry.updatedAt > 0 && Date.now() - entry.updatedAt < staleTime
    if (!isFresh) {
      runFetch(fullKey, fetcher).catch(() => {})
    }
  }, [fullKey, staleTime, maxAge])

  const refetch = useCallback(() => {
    if (!fullKey) return Promise.resolve(null)
    return runFetch(fullKey, fetcher).catch(() => null)
  }, [fullKey, fetcher])

  const entry = fullKey ? readEntry(fullKey, maxAge) : null
  const status = fullKey ? (statusMap.get(fullKey) || { validating: false, error: '' }) : { validating: false, error: '' }

  return {
    data: entry ? entry.data : undefined,
    updatedAt: entry ? entry.updatedAt : 0,
    isLoading: Boolean(fullKey && !entry && (status.validating || !status.error)),
    isValidating: Boolean(fullKey && status.validating),
    error: status.error || '',
    refetch
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key) return
    if (e.key === SESSION_KEY && !e.newValue) {
      authResetListeners.forEach((cb) => cb())
      return
    }
    const prefix = `${CACHE_VERSION}:${currentUserScope}:`
    if (e.key.startsWith(prefix)) {
      if (!e.newValue) {
        memoryCache.delete(e.key)
      } else {
        try {
          const parsed = JSON.parse(e.newValue)
          if (parsed && 'data' in parsed) memoryCache.set(e.key, parsed)
        } catch {}
      }
      notify(e.key)
    }
  })
}