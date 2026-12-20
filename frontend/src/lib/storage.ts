import type { Playlist, Settings, Track } from '../types'

const KEYS = {
  favorites: 'nexus:favorites',
  playlists: 'nexus:playlists',
  tracks: 'nexus:tracks:v2',
  volume: 'nexus:volume',
  shuffle: 'nexus:shuffle',
  repeat: 'nexus:repeat',
  history: 'nexus:history',
  settings: 'nexus:settings',
}

export const defaultSettings: Settings = {
  cacheLimitMB: 0,
  downloadFolder: '',
  autoUpdateTools: true,
  radio: true,
  closeToTray: true,
}

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function saveJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
  }
}

export const storage = {
  loadFavorites: () => {
    const v = loadJSON<unknown>(KEYS.favorites, [])
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  },
  saveFavorites: (ids: string[]) => saveJSON(KEYS.favorites, ids),

  loadPlaylists: () => {
    const v = loadJSON<unknown>(KEYS.playlists, [])
    if (!Array.isArray(v)) return []
    return v.filter(
      (p): p is Playlist =>
        !!p && typeof p === 'object' && typeof (p as Playlist).id === 'string' && Array.isArray((p as Playlist).trackIds),
    )
  },
  savePlaylists: (playlists: Playlist[]) => saveJSON(KEYS.playlists, playlists),

  loadTracks: (): Track[] => {
    const v = loadJSON<unknown>(KEYS.tracks, [])
    if (!Array.isArray(v)) return []
    return v
      .filter((t): t is Track => !!t && typeof t === 'object' && typeof (t as Track).id === 'string')
      .map(t => ({
        id: t.id,
        title: typeof t.title === 'string' ? t.title : t.id,
        artist: typeof t.artist === 'string' ? t.artist : '',
        duration: typeof t.duration === 'number' ? t.duration : 0,
        thumbnail: typeof t.thumbnail === 'string' ? t.thumbnail : undefined,
        url: '',
        cached: false,
      }))
  },
  saveTracks: (tracks: Track[]) =>
    saveJSON(
      KEYS.tracks,
      tracks.map(t => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        duration: t.duration,
        thumbnail: t.thumbnail,
      })),
    ),

  loadVolume: () => {
    try {
      const raw = localStorage.getItem(KEYS.volume)
      const n = raw ? Number(raw) : NaN
      return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.8
    } catch {
      return 0.8
    }
  },
  saveVolume: (v: number) => {
    try {
      localStorage.setItem(KEYS.volume, String(v))
    } catch {
    }
  },

  loadShuffle: () => {
    try {
      return localStorage.getItem(KEYS.shuffle) === 'true'
    } catch {
      return false
    }
  },
  saveShuffle: (v: boolean) => {
    try {
      localStorage.setItem(KEYS.shuffle, String(v))
    } catch {
    }
  },

  loadRepeat: () => {
    try {
      const raw = localStorage.getItem(KEYS.repeat)
      return raw === 'all' || raw === 'one' ? raw : 'off'
    } catch {
      return 'off'
    }
  },
  saveRepeat: (v: string) => {
    try {
      localStorage.setItem(KEYS.repeat, v)
    } catch {
    }
  },

  loadHistory: () => {
    const v = loadJSON<unknown>(KEYS.history, [])
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  },
  saveHistory: (ids: string[]) => saveJSON(KEYS.history, ids),

  loadSettings: (): Settings => {
    const v = loadJSON<Partial<Settings>>(KEYS.settings, {})
    const cacheLimitMB = Number(v.cacheLimitMB)
    return {
      cacheLimitMB: Number.isFinite(cacheLimitMB) && cacheLimitMB > 0 ? cacheLimitMB : 0,
      downloadFolder: typeof v.downloadFolder === 'string' ? v.downloadFolder : '',
      autoUpdateTools: typeof v.autoUpdateTools === 'boolean' ? v.autoUpdateTools : true,
      radio: typeof v.radio === 'boolean' ? v.radio : true,
      closeToTray: typeof v.closeToTray === 'boolean' ? v.closeToTray : true,
    }
  },
  saveSettings: (s: Settings) => saveJSON(KEYS.settings, s),
}
