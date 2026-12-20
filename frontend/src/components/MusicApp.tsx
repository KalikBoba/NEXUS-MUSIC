import { useEffect, useMemo, useRef, useState } from 'react'
import { Events } from '@wailsio/runtime'
import type { Playlist, RepeatMode, Settings, Track } from '../types'
import { storage } from '../lib/storage'
import { errMsg, plural } from '../lib/format'
import {
  searchMusic, playMusic, refreshAudio, downloadMusic, cacheClear,
  saveTrack, pickFolder, cacheTrim, relatedTracks, updateTools, saveText, importText,
  setCloseToTray, type YTTrack,
} from '../api/music'
import Sidebar, { type Page } from './Sidebar'
import Topbar from './Topbar'
import TrackList from './TrackList'
import SearchPage from './SearchPage'
import Player from './Player'
import Modal from './Modal'
import HomeHero from './HomeHero'
import FullPlayer from './FullPlayer'
import QueuePage from './QueuePage'
import SettingsPage from './SettingsPage'

type Props = {
  user: string
  toolsReady: boolean
  toolsMessage: string
  onLogout: () => void
}

type ModalState =
  | { kind: 'new-playlist' }
  | { kind: 'delete-playlist'; id: string; name: string }
  | null

const ytToTrack = (item: YTTrack): Track => ({
  id: item.id,
  title: item.title,
  artist: item.artist,
  duration: item.duration,
  thumbnail: item.thumbnail,
  url: item.url || '',
})

export default function MusicApp({ user, toolsReady, toolsMessage, onLogout }: Props) {
  const [tracks, setTracks] = useState<Track[]>(() => storage.loadTracks())
  const [current, setCurrent] = useState<Track | null>(null)
  const [playing, setPlaying] = useState(false)
  const [favorites, setFavorites] = useState<string[]>(() => storage.loadFavorites())
  const [playlists, setPlaylists] = useState<Playlist[]>(() => storage.loadPlaylists())
  const [history, setHistory] = useState<string[]>(() => storage.loadHistory())
  const [settings, setSettings] = useState<Settings>(() => storage.loadSettings())
  const [page, setPage] = useState<Page>('home')
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState<number>(() => storage.loadVolume())
  const [shuffle, setShuffle] = useState<boolean>(() => storage.loadShuffle())
  const [repeat, setRepeat] = useState<RepeatMode>(() => storage.loadRepeat())
  const [queue, setQueue] = useState<Track[]>([])

  const [ytQuery, setYtQuery] = useState('')
  const [ytResults, setYtResults] = useState<YTTrack[]>([])
  const [searching, setSearching] = useState(false)
  const [ytError, setYtError] = useState<string | null>(null)
  const [loadingTrackId, setLoadingTrackId] = useState<string | null>(null)
  const [clearingCache, setClearingCache] = useState(false)
  const [trimming, setTrimming] = useState(false)
  const [updatingTools, setUpdatingTools] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const [modal, setModal] = useState<ModalState>(null)
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [lyricsOpen, setLyricsOpen] = useState(false)

  const audioRef = useRef<HTMLAudioElement>(null)
  const currentRef = useRef<Track | null>(null)
  const queueRef = useRef<Track[]>([])
  const repeatRef = useRef<RepeatMode>(repeat)
  const shuffleRef = useRef<boolean>(shuffle)
  const settingsRef = useRef<Settings>(settings)
  const modalRef = useRef<ModalState>(null)
  const durationRef = useRef(0)
  const retryRef = useRef<{ id: string; stage: number }>({ id: '', stage: 0 })
  const startAtRef = useRef<{ id: string; time: number } | null>(null)
  const stallTimer = useRef<number | undefined>(undefined)
  const tickRef = useRef({ time: 0, at: 0 })
  const toastTimer = useRef<number | undefined>(undefined)
  const loadingRef = useRef<string | null>(null)
  const radioBusy = useRef(false)
  const trimInit = useRef(false)
  const autoUpdateDone = useRef(false)

  const notify = (msg: string) => {
    setToast(msg)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3000)
  }

  const cancelStallTimer = () => {
    if (stallTimer.current) {
      window.clearTimeout(stallTimer.current)
      stallTimer.current = undefined
    }
  }

  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    if (stallTimer.current) window.clearTimeout(stallTimer.current)
  }, [])

  useEffect(() => { currentRef.current = current }, [current])
  useEffect(() => { repeatRef.current = repeat }, [repeat])
  useEffect(() => { shuffleRef.current = shuffle }, [shuffle])
  useEffect(() => { loadingRef.current = loadingTrackId }, [loadingTrackId])
  useEffect(() => { queueRef.current = queue }, [queue])
  useEffect(() => { settingsRef.current = settings }, [settings])
  useEffect(() => { modalRef.current = modal }, [modal])
  useEffect(() => { durationRef.current = duration }, [duration])

  useEffect(() => { storage.saveTracks(tracks) }, [tracks])
  useEffect(() => { storage.saveFavorites(favorites) }, [favorites])
  useEffect(() => { storage.savePlaylists(playlists) }, [playlists])
  useEffect(() => { storage.saveHistory(history) }, [history])
  useEffect(() => { storage.saveSettings(settings) }, [settings])
  useEffect(() => { storage.saveVolume(volume) }, [volume])
  useEffect(() => { storage.saveShuffle(shuffle) }, [shuffle])
  useEffect(() => { storage.saveRepeat(repeat) }, [repeat])

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume])

  useEffect(() => {
    void setCloseToTray(settings.closeToTray)
  }, [settings.closeToTray])

  const markCacheCleared = () => {
    setTracks(prev => prev.map(t => (
      t.cached && t.id !== currentRef.current?.id ? { ...t, url: '', cached: false } : t
    )))
  }

  useEffect(() => {
    const limit = settings.cacheLimitMB
    if (limit <= 0) {
      trimInit.current = true
      return
    }
    cacheTrim(limit)
      .then(n => {
        if (n > 0) {
          markCacheCleared()
          if (trimInit.current) notify(`Кэш подчищен: удалено файлов ${n}`)
        }
      })
      .catch(() => {})
      .finally(() => { trimInit.current = true })
  }, [settings.cacheLimitMB])

  useEffect(() => {
    if (autoUpdateDone.current || !settings.autoUpdateTools) return
    autoUpdateDone.current = true
    updateTools()
      .then(msg => {
        if (msg && msg.includes('обновлён')) notify('yt-dlp обновлён')
      })
      .catch(() => {})
  }, [settings.autoUpdateTools])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !current || !current.url) return
    const startAt = startAtRef.current
    const resume = startAt && startAt.id === current.id ? startAt.time : 0
    startAtRef.current = null

    cancelStallTimer()
    audio.src = current.url
    audio.load()
    if (resume > 0) {
      try { audio.currentTime = resume } catch {  }
    } else {
      setProgress(0)
    }
    setDuration(current.duration || 0)
    audio.play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false))
  }, [current])

  const upsertTrack = (t: Track) => {
    setTracks(prev => (prev.some(x => x.id === t.id) ? prev.map(x => (x.id === t.id ? { ...x, ...t } : x)) : [...prev, t]))
  }

  const rememberTrack = (id: string) => {
    setHistory(prev => [id, ...prev.filter(x => x !== id)].slice(0, 50))
  }

  const applyResolved = (base: Track, res: YTTrack): Track => ({
    id: base.id,
    title: res.title && res.title !== res.id ? res.title : base.title,
    artist: res.artist || base.artist,
    duration: res.duration || base.duration || 0,
    thumbnail: res.thumbnail || base.thumbnail || `https://i.ytimg.com/vi/${base.id}/hqdefault.jpg`,
    url: res.url || '',
    cached: !!res.cached_path,
  })

  const resolveTrack = async (base: Track, force = false): Promise<Track> => {
    const res = force ? await refreshAudio(base.id) : await playMusic(base.id)
    const t = applyResolved(base, res)
    if (!t.url) throw new Error('Не удалось получить аудио-URL')
    upsertTrack(t)
    return t
  }

  const openTrack = async (track: Track, list?: Track[]) => {
    if (currentRef.current?.id === track.id) {
      togglePlay()
      return
    }
    if (loadingRef.current) return
    if (list) setQueue(list)
    setLoadingTrackId(track.id)
    try {
      let t = track
      if (!t.url) t = await resolveTrack(t)
      retryRef.current = { id: '', stage: 0 }
      rememberTrack(t.id)
      setCurrent(t)
    } catch (e) {
      notify('Не удалось включить: ' + errMsg(e))
    } finally {
      setLoadingTrackId(null)
    }
  }

  const playRelated = async () => {
    const cur = currentRef.current
    if (!cur || radioBusy.current) return
    radioBusy.current = true
    try {
      notify('Ищу похожие треки...')
      const list = await relatedTracks(cur.id, cur.artist || cur.title, 8)
      const fresh = list.filter(t => t.id !== cur.id)
      if (!fresh.length) {
        setPlaying(false)
        notify('Похожие треки не найдены')
        return
      }
      const nextTracks = fresh.map(ytToTrack)
      setQueue(prev => [...prev, ...nextTracks.filter(t => !prev.some(p => p.id === t.id))])
      await openTrack(nextTracks[0])
    } catch {
      setPlaying(false)
      notify('Не удалось подобрать похожие треки')
    } finally {
      radioBusy.current = false
    }
  }

  const playNext = async (fromEnded = false) => {
    const q = queueRef.current
    if (!q.length) {
      if (fromEnded && settingsRef.current.radio) await playRelated()
      return
    }
    const idx = q.findIndex(t => t.id === currentRef.current?.id)
    const atEnd = idx === -1 || idx === q.length - 1
    if (fromEnded && repeatRef.current === 'off' && atEnd) {
      if (settingsRef.current.radio && currentRef.current) {
        await playRelated()
      } else {
        setPlaying(false)
      }
      return
    }
    let next: Track
    if (shuffleRef.current && q.length > 1) {
      let n = Math.floor(Math.random() * q.length)
      while (n === idx) n = Math.floor(Math.random() * q.length)
      next = q[n]
    } else {
      next = q[(idx + 1 + q.length) % q.length]
    }
    await openTrack(next)
  }

  const playPrevious = () => {
    const audio = audioRef.current
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0
      setProgress(0)
      return
    }
    const q = queueRef.current
    if (!q.length) return
    const idx = q.findIndex(t => t.id === currentRef.current?.id)
    void openTrack(q[(idx - 1 + q.length) % q.length])
  }

  const playAudio = () => {
    const audio = audioRef.current
    if (!audio || !currentRef.current) return
    if (audio.paused) {
      audio.play().then(() => setPlaying(true)).catch(e => notify('Ошибка воспроизведения: ' + errMsg(e)))
    }
  }

  const pauseAudio = () => {
    audioRef.current?.pause()
  }

  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio || !currentRef.current) return
    if (audio.paused) {
      playAudio()
    } else {
      pauseAudio()
      setPlaying(false)
    }
  }

  const handleEnded = () => {
    const audio = audioRef.current
    if (repeatRef.current === 'one' && audio) {
      audio.currentTime = 0
      audio.play().catch(() => {})
      return
    }
    void playNext(true)
  }

  const recoverPlayback = async (mode: 'error' | 'stall') => {
    const cur = currentRef.current
    if (!cur || loadingRef.current) return
    if (retryRef.current.id !== cur.id) retryRef.current = { id: cur.id, stage: 0 }
    const stage = retryRef.current.stage

    if (mode === 'stall') {
      if (stage >= 3) return
      retryRef.current.stage = 3
    } else {
      if (stage >= 3) {
        setPlaying(false)
        notify('Не удалось воспроизвести трек')
        return
      }
      retryRef.current.stage = stage + 1
    }

    const at = audioRef.current?.currentTime || 0
    if (at > 0.5) startAtRef.current = { id: cur.id, time: at }
    setLoadingTrackId(cur.id)
    try {
      let t: Track
      if (mode === 'error' && stage === 0) {
        t = await resolveTrack(cur, true)
      } else {
        const res = await downloadMusic(cur.id)
        t = applyResolved(cur, res)
        if (!t.url) throw new Error('Не удалось получить аудио-URL')
        upsertTrack(t)
      }
      setCurrent(t)
    } catch (e) {
      setPlaying(false)
      notify('Ошибка воспроизведения: ' + errMsg(e))
    } finally {
      setLoadingTrackId(null)
    }
  }

  const handleAudioError = () => {
    cancelStallTimer()
    void recoverPlayback('error')
  }

  useEffect(() => {
    if (!playing) {
      tickRef.current = { time: 0, at: 0 }
      return
    }
    const iv = window.setInterval(() => {
      const a = audioRef.current
      if (!a || a.paused || a.ended || loadingRef.current) {
        tickRef.current = { time: 0, at: 0 }
        return
      }
      const now = Date.now()
      const t = a.currentTime
      if (tickRef.current.time === 0 || t !== tickRef.current.time) {
        tickRef.current = { time: t, at: now }
        return
      }
      if (now - tickRef.current.at > 3000) {
        tickRef.current = { time: 0, at: 0 }
        void recoverPlayback('stall')
      }
    }, 1000)
    return () => window.clearInterval(iv)
  }, [playing])

  const handleAudioWaiting = () => {
    cancelStallTimer()
    stallTimer.current = window.setTimeout(() => {
      stallTimer.current = undefined
      const audio = audioRef.current
      if (!audio || audio.paused || audio.ended || loadingRef.current) return
      void recoverPlayback('stall')
    }, 2500)
  }

  const doSearch = async () => {
    const q = ytQuery.trim()
    if (!q || searching) return
    setSearching(true)
    setYtError(null)
    try {
      const results = await searchMusic(q, 10)
      setYtResults(results)
      if (results.length === 0) setYtError('Ничего не найдено')
    } catch (e) {
      setYtError(errMsg(e))
    } finally {
      setSearching(false)
    }
  }

  const playFromYT = async (item: YTTrack) => {
    if (loadingRef.current) return
    const existing = tracks.find(t => t.id === item.id)
    if (existing?.url) {
      await openTrack(existing, ytResults.map(ytToTrack))
      return
    }
    setLoadingTrackId(item.id)
    setYtError(null)
    try {
      const base: Track = {
        id: item.id,
        title: item.title,
        artist: item.artist,
        duration: item.duration,
        thumbnail: item.thumbnail,
        url: '',
      }
      const res = await playMusic(item.id)
      const t = applyResolved(base, res)
      if (!t.url) throw new Error('Не удалось получить аудио-URL')
      retryRef.current = { id: '', stage: 0 }
      upsertTrack(t)
      rememberTrack(t.id)
      setQueue(ytResults.map(ytToTrack))
      setCurrent(t)
    } catch (e) {
      setYtError(errMsg(e))
    } finally {
      setLoadingTrackId(null)
    }
  }

  const playNextInQueue = (track: Track) => {
    setQueue(prev => {
      const without = prev.filter(t => t.id !== track.id)
      const curId = currentRef.current?.id
      if (!curId) return [...without, track]
      const idx = without.findIndex(t => t.id === curId)
      if (idx === -1) return [...without, track]
      const copy = [...without]
      copy.splice(idx + 1, 0, track)
      return copy
    })
    notify(`Следующим: ${track.title}`)
  }

  const moveInQueue = (index: number, delta: number) => {
    setQueue(prev => {
      const j = index + delta
      if (j < 0 || j >= prev.length) return prev
      const copy = [...prev]
      const [it] = copy.splice(index, 1)
      copy.splice(j, 0, it)
      return copy
    })
  }

  const removeFromQueue = (id: string) => {
    setQueue(prev => prev.filter(t => t.id !== id || t.id === currentRef.current?.id))
  }

  const clearQueue = () => {
    setQueue(prev => (currentRef.current ? prev.filter(t => t.id === currentRef.current!.id) : []))
  }

  const toggleFavorite = (id: string) => {
    setFavorites(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
  }

  const cycleRepeat = () => setRepeat(p => (p === 'off' ? 'all' : p === 'all' ? 'one' : 'off'))

  const openNewPlaylist = () => {
    setNewPlaylistName('')
    setModal({ kind: 'new-playlist' })
  }

  const createPlaylist = () => {
    const name = newPlaylistName.trim()
    if (!name) return
    setPlaylists(prev => [...prev, { id: crypto.randomUUID(), name, trackIds: [] }])
    setModal(null)
    notify(`Плейлист «${name}» создан`)
  }

  const deletePlaylist = (pl: Playlist) => {
    setPlaylists(prev => prev.filter(p => p.id !== pl.id))
    if (activePlaylistId === pl.id) {
      setActivePlaylistId(null)
      setPage('home')
    }
    setModal(null)
    notify(`Плейлист «${pl.name}» удалён`)
  }

  const toggleInPlaylist = (trackId: string, playlistId: string) => {
    setPlaylists(prev => prev.map(p =>
      p.id === playlistId
        ? { ...p, trackIds: p.trackIds.includes(trackId) ? p.trackIds.filter(t => t !== trackId) : [...p.trackIds, trackId] }
        : p,
    ))
  }

  const addToPlaylist = (trackId: string, playlistId: string) => {
    let added = false
    let name = ''
    setPlaylists(prev => prev.map(p => {
      if (p.id !== playlistId) return p
      name = p.name
      if (p.trackIds.includes(trackId)) return p
      added = true
      return { ...p, trackIds: [...p.trackIds, trackId] }
    }))
    window.setTimeout(() => {
      notify(added ? `Добавлено в «${name}»` : `Уже в «${name}»`)
    }, 0)
  }

  const reorderPlaylist = (fromId: string, toId: string) => {
    if (!activePlaylistId) return
    setPlaylists(prev => prev.map(p => {
      if (p.id !== activePlaylistId) return p
      const ids = [...p.trackIds]
      const from = ids.indexOf(fromId)
      const to = ids.indexOf(toId)
      if (from < 0 || to < 0 || from === to) return p
      ids.splice(from, 1)
      ids.splice(to, 0, fromId)
      return { ...p, trackIds: ids }
    }))
  }

  const openPlaylist = (id: string) => {
    setActivePlaylistId(id)
    setPage('playlist')
  }

  const clearCache = async () => {
    if (clearingCache) return
    setClearingCache(true)
    try {
      const n = await cacheClear()
      notify(`Кэш очищен. Удалено файлов: ${n}`)
      markCacheCleared()
    } catch (e) {
      notify('Ошибка очистки кэша: ' + errMsg(e))
    } finally {
      setClearingCache(false)
    }
  }

  const trimCache = async () => {
    if (trimming || settings.cacheLimitMB <= 0) return
    setTrimming(true)
    try {
      const n = await cacheTrim(settings.cacheLimitMB)
      markCacheCleared()
      notify(n > 0 ? `Кэш подчищен. Удалено файлов: ${n}` : 'Кэш уже в пределах лимита')
    } catch (e) {
      notify('Ошибка очистки кэша: ' + errMsg(e))
    } finally {
      setTrimming(false)
    }
  }

  const doUpdateTools = async () => {
    if (updatingTools) return
    setUpdatingTools(true)
    try {
      const msg = await updateTools()
      if (msg) notify(msg)
    } catch (e) {
      notify('Ошибка обновления: ' + errMsg(e))
    } finally {
      setUpdatingTools(false)
    }
  }

  const updateSettings = (patch: Partial<Settings>) => {
    setSettings(prev => ({ ...prev, ...patch }))
  }

  const chooseDownloadFolder = async () => {
    try {
      const dir = await pickFolder()
      if (dir) updateSettings({ downloadFolder: dir })
    } catch (e) {
      notify('Не удалось выбрать папку: ' + errMsg(e))
    }
  }

  const handleDownload = async (track: Track) => {
    if (downloadingId) return
    setDownloadingId(track.id)
    try {
      const path = await saveTrack(track.id, track.title, track.artist, settings.downloadFolder)
      if (path) notify('Сохранено: ' + path)
    } catch (e) {
      notify('Не удалось сохранить: ' + errMsg(e))
    } finally {
      setDownloadingId(null)
    }
  }

  const exportPlaylists = async () => {
    try {
      const data = {
        app: 'nexus-music',
        version: 1,
        playlists,
        tracks: tracks.map(t => ({
          id: t.id, title: t.title, artist: t.artist, duration: t.duration, thumbnail: t.thumbnail,
        })),
      }
      const path = await saveText('nexus-playlists.json', JSON.stringify(data, null, 2))
      if (path) notify('Плейлисты сохранены: ' + path)
    } catch (e) {
      notify('Ошибка экспорта: ' + errMsg(e))
    }
  }

  const importPlaylists = async () => {
    try {
      const raw = await importText()
      if (!raw) return
      const parsed = JSON.parse(raw) as unknown
      const list = Array.isArray(parsed)
        ? parsed
        : (parsed && typeof parsed === 'object' ? (parsed as { playlists?: unknown }).playlists : null)
      if (!Array.isArray(list)) throw new Error('неверный формат файла')
      const incoming: Playlist[] = []
      for (const item of list) {
        if (!item || typeof item !== 'object') continue
        const p = item as Partial<Playlist>
        if (typeof p.name !== 'string' || !Array.isArray(p.trackIds)) continue
        const ids = p.trackIds.filter((x): x is string => typeof x === 'string')
        incoming.push({ id: typeof p.id === 'string' && p.id ? p.id : crypto.randomUUID(), name: p.name.trim() || 'Плейлист', trackIds: ids })
      }
      if (!incoming.length) throw new Error('в файле нет плейлистов')
      const rawTracks = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? ((parsed as { tracks?: unknown }).tracks)
        : null
      if (Array.isArray(rawTracks)) {
        setTracks(prev => {
          const known = new Set(prev.map(t => t.id))
          const extra: Track[] = []
          for (const item of rawTracks) {
            if (!item || typeof item !== 'object') continue
            const t = item as Partial<Track>
            if (typeof t.id !== 'string' || !t.id || known.has(t.id)) continue
            known.add(t.id)
            extra.push({
              id: t.id,
              title: typeof t.title === 'string' && t.title ? t.title : t.id,
              artist: typeof t.artist === 'string' ? t.artist : '',
              duration: typeof t.duration === 'number' ? t.duration : 0,
              thumbnail: typeof t.thumbnail === 'string' ? t.thumbnail : undefined,
              url: '',
            })
          }
          return extra.length ? [...prev, ...extra] : prev
        })
      }
      setPlaylists(prev => {
        const next = [...prev]
        for (const pl of incoming) {
          const same = next.find(p => p.id === pl.id)
          if (same) {
            const merged = Array.from(new Set([...same.trackIds, ...pl.trackIds]))
            const i = next.indexOf(same)
            next[i] = { ...same, trackIds: merged }
          } else {
            next.push(pl)
          }
        }
        return next
      })
      notify(`Импортировано плейлистов: ${incoming.length}`)
    } catch (e) {
      notify('Ошибка импорта: ' + errMsg(e))
    }
  }

  const doLogout = async () => {
    onLogout()
  }

  const playlistTracks = (pl: Playlist): Track[] => {
    const byId = new Map(tracks.map(t => [t.id, t]))
    return pl.trackIds.map(id => byId.get(id)).filter((t): t is Track => !!t)
  }

  const visibleTracks = useMemo(() => {
    let base = tracks
    if (page === 'favorites') base = base.filter(t => favorites.includes(t.id))
    else if (page === 'playlist' && activePlaylistId) {
      const pl = playlists.find(p => p.id === activePlaylistId)
      if (pl) base = playlistTracks(pl)
    }
    const q = search.trim().toLowerCase()
    if (q) base = base.filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(q))
    return base
  }, [tracks, favorites, page, activePlaylistId, playlists, search])

  const historyTracks = useMemo(() => {
    const byId = new Map(tracks.map(t => [t.id, t]))
    return history.map(id => byId.get(id)).filter((t): t is Track => !!t).slice(0, 10)
  }, [history, tracks])

  const heading = () => {
    if (page === 'favorites') return 'Избранное'
    if (page === 'library') return 'Все треки'
    if (page === 'playlist') return playlists.find(p => p.id === activePlaylistId)?.name || 'Плейлист'
    return 'Недавно добавленные'
  }

  const isTrackPage = page === 'home' || page === 'library' || page === 'favorites' || page === 'playlist'

  const seek = (v: number) => {
    const audio = audioRef.current
    if (audio) audio.currentTime = v
    setProgress(v)
  }

  const seekBy = (delta: number) => {
    const audio = audioRef.current
    if (!audio || !currentRef.current) return
    const max = durationRef.current || audio.duration || 0
    const next = Math.max(0, Math.min(max > 0 ? max : Infinity, audio.currentTime + delta))
    seek(next)
  }

  const volumeBy = (delta: number) => {
    setVolume(v => Math.min(1, Math.max(0, Math.round((v + delta) * 100) / 100)))
  }

  const openFullscreen = () => setFullscreen(true)

  const closeFullscreen = () => {
    setFullscreen(false)
    setLyricsOpen(false)
  }

  const toggleFullscreen = () => {
    if (fullscreen) {
      setFullscreen(false)
      setLyricsOpen(false)
    } else {
      setFullscreen(true)
    }
  }

  const toggleLyrics = () => {
    if (fullscreen) {
      setLyricsOpen(v => !v)
    } else {
      setFullscreen(true)
      setLyricsOpen(true)
    }
  }

  const openSearchPage = () => {
    setFullscreen(false)
    setLyricsOpen(false)
    setPage('search')
    window.setTimeout(() => {
      document.querySelector<HTMLInputElement>('.search-input input')?.focus()
    }, 60)
  }

  const actionsRef = useRef({
    togglePlay, play: playAudio, pause: pauseAudio, next: () => { void playNext(false) },
    prev: playPrevious, seek, seekBy, volumeBy, openSearchPage,
  })
  actionsRef.current = {
    togglePlay, play: playAudio, pause: pauseAudio, next: () => { void playNext(false) },
    prev: playPrevious, seek, seekBy, volumeBy, openSearchPage,
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.key === 'Escape' && fullscreen) {
        closeFullscreen()
        return
      }
      if (modalRef.current) return
      const a = actionsRef.current
      if (e.code === 'Space') {
        e.preventDefault()
        a.togglePlay()
        return
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const dir = e.key === 'ArrowRight' ? 1 : -1
        if (e.ctrlKey) {
          e.preventDefault()
          a.volumeBy(0.05 * dir)
        } else {
          e.preventDefault()
          a.seekBy((e.shiftKey ? 30 : 5) * dir)
        }
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        a.openSearchPage()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  useEffect(() => {
    const offs = [
      Events.On('tray:playpause', () => actionsRef.current.togglePlay()),
      Events.On('tray:next', () => actionsRef.current.next()),
      Events.On('tray:prev', () => actionsRef.current.prev()),
    ]
    return () => { offs.forEach(off => off()) }
  }, [])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !current) return
    const ms = navigator.mediaSession
    try {
      ms.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist || '',
        album: 'NEXUS MUSIC',
        artwork: current.thumbnail ? [{ src: current.thumbnail, sizes: '512x512', type: 'image/jpeg' }] : [],
      })
      ms.playbackState = playing ? 'playing' : 'paused'
      ms.setActionHandler('play', () => actionsRef.current.play())
      ms.setActionHandler('pause', () => actionsRef.current.pause())
      ms.setActionHandler('previoustrack', () => actionsRef.current.prev())
      ms.setActionHandler('nexttrack', () => actionsRef.current.next())
      ms.setActionHandler('seekto', d => {
        if (typeof d.seekTime === 'number') actionsRef.current.seek(d.seekTime)
      })
      ms.setActionHandler('seekbackward', d => actionsRef.current.seekBy(-(d.seekOffset || 10)))
      ms.setActionHandler('seekforward', d => actionsRef.current.seekBy(d.seekOffset || 10))
    } catch {
    }
    return () => {
      try {
        ms.setActionHandler('play', null)
        ms.setActionHandler('pause', null)
        ms.setActionHandler('previoustrack', null)
        ms.setActionHandler('nexttrack', null)
        ms.setActionHandler('seekto', null)
        ms.setActionHandler('seekbackward', null)
        ms.setActionHandler('seekforward', null)
      } catch {
      }
    }
  }, [current, playing])

  const listHandlers = {
    onToggleFavorite: toggleFavorite,
    onToggleInPlaylist: toggleInPlaylist,
    onPlayNext: playNextInQueue,
    onDownload: handleDownload,
    downloadingId,
  }

  return (
    <div className="layout">
      <audio
        ref={audioRef}
        onLoadedMetadata={e => setDuration(e.currentTarget.duration || 0)}
        onDurationChange={e => setDuration(e.currentTarget.duration || 0)}
        onEnded={handleEnded}
        onError={handleAudioError}
        onWaiting={handleAudioWaiting}
        onPlaying={cancelStallTimer}
        onTimeUpdate={e => { cancelStallTimer(); setProgress(e.currentTarget.currentTime) }}
        onPlay={() => setPlaying(true)}
        onPause={() => { cancelStallTimer(); setPlaying(false) }}
      />

      <Sidebar
        page={page}
        playlists={playlists}
        activePlaylistId={activePlaylistId}
        user={user}
        toolsReady={toolsReady}
        toolsMessage={toolsMessage}
        queueCount={queue.length}
        onNavigate={setPage}
        onOpenPlaylist={openPlaylist}
        onNewPlaylist={openNewPlaylist}
        onDeletePlaylist={pl => setModal({ kind: 'delete-playlist', id: pl.id, name: pl.name })}
        onDropTrackToPlaylist={addToPlaylist}
        onExportPlaylists={() => { void exportPlaylists() }}
        onImportPlaylists={() => { void importPlaylists() }}
        onLogout={doLogout}
      />

      <main className="main">
        <Topbar
          search={search}
          onSearchChange={setSearch}
          onOpenSearch={() => setPage('search')}
        />

        <div className="content">
          {page === 'search' ? (
            <SearchPage
              query={ytQuery}
              onQueryChange={setYtQuery}
              onSearch={doSearch}
              searching={searching}
              error={ytError}
              results={ytResults}
              loadingTrackId={loadingTrackId}
              onPlay={playFromYT}
              onClearCache={clearCache}
              clearingCache={clearingCache}
            />
          ) : page === 'settings' ? (
            <SettingsPage
              settings={settings}
              onUpdate={updateSettings}
              onPickFolder={() => { void chooseDownloadFolder() }}
              onUpdateTools={() => { void doUpdateTools() }}
              updatingTools={updatingTools}
              onTrimCache={() => { void trimCache() }}
              trimming={trimming}
              onClearCache={() => { void clearCache() }}
              clearingCache={clearingCache}
              onExportPlaylists={() => { void exportPlaylists() }}
              onImportPlaylists={() => { void importPlaylists() }}
            />
          ) : page === 'queue' ? (
            <QueuePage
              queue={queue}
              currentId={current?.id ?? null}
              playing={playing}
              loadingId={loadingTrackId}
              onPlay={track => { void openTrack(track) }}
              onMove={moveInQueue}
              onRemove={removeFromQueue}
              onClear={clearQueue}
            />
          ) : (
            <>
              {page === 'home' && (
                <HomeHero
                  user={user}
                  tracksCount={tracks.length}
                  favoritesCount={favorites.length}
                  playlistsCount={playlists.length}
                />
              )}

              {page === 'home' && historyTracks.length > 0 && (
                <section className="block">
                  <div className="head">
                    <h2>Недавно слушал</h2>
                    <span className="count">{historyTracks.length}</span>
                  </div>
                  <TrackList
                    tracks={historyTracks}
                    currentId={current?.id ?? null}
                    playing={playing}
                    loadingId={loadingTrackId}
                    favorites={favorites}
                    playlists={playlists}
                    emptyTitle=""
                    emptyText=""
                    onPlay={track => { void openTrack(track, historyTracks) }}
                    {...listHandlers}
                  />
                </section>
              )}

              {isTrackPage && (
                <section className="block">
                  <div className="head">
                    <h2>{heading()}</h2>
                    <span className="count">{visibleTracks.length} {plural(visibleTracks.length, 'трек', 'трека', 'треков')}</span>
                  </div>

                  <TrackList
                    tracks={visibleTracks}
                    currentId={current?.id ?? null}
                    playing={playing}
                    loadingId={loadingTrackId}
                    favorites={favorites}
                    playlists={playlists}
                    emptyTitle={search ? 'Ничего не найдено' : page === 'favorites' ? 'В избранном пусто' : 'Библиотека пуста'}
                    emptyText={
                      search
                        ? 'Попробуйте другой запрос.'
                        : page === 'favorites'
                          ? 'Отметьте трек звёздочкой, и он появится здесь.'
                          : page === 'playlist'
                            ? 'Перетащите трек в плейлист из библиотеки или добавьте через список в строке.'
                            : 'Найдите песню через поиск.'
                    }
                    onPlay={track => { void openTrack(track, visibleTracks) }}
                    onReorder={page === 'playlist' ? reorderPlaylist : undefined}
                    {...listHandlers}
                  />

                  {!search && visibleTracks.length === 0 && (page === 'home' || page === 'library') && (
                    <div className="find-more">
                      <button className="btn" onClick={() => setPage('search')}>Найти музыку</button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>

      {fullscreen && (
        <FullPlayer
          track={current}
          progress={progress}
          lyricsOpen={lyricsOpen}
          onClose={closeFullscreen}
          onSeek={seek}
        />
      )}

      <Player
        current={current}
        playing={playing}
        loading={!!loadingTrackId}
        shuffle={shuffle}
        repeat={repeat}
        volume={volume}
        progress={progress}
        duration={duration}
        fullscreen={fullscreen}
        lyricsOpen={lyricsOpen}
        onTogglePlay={togglePlay}
        onNext={() => { void playNext(false) }}
        onPrevious={playPrevious}
        onToggleShuffle={() => setShuffle(s => !s)}
        onCycleRepeat={cycleRepeat}
        onSeek={seek}
        onVolumeChange={setVolume}
        onToggleLyrics={toggleLyrics}
        onToggleFullscreen={toggleFullscreen}
        onOpenFullscreen={openFullscreen}
      />

      {modal?.kind === 'new-playlist' && (
        <Modal title="Новый плейлист" onClose={() => setModal(null)}>
          <input
            className="input"
            placeholder="название плейлиста"
            value={newPlaylistName}
            onChange={e => setNewPlaylistName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && createPlaylist()}
            autoFocus
            maxLength={60}
          />
          <div className="modal-actions">
            <button className="btn btn-plain" onClick={() => setModal(null)}>Отмена</button>
            <button className="btn" onClick={createPlaylist} disabled={!newPlaylistName.trim()}>Создать</button>
          </div>
        </Modal>
      )}

      {modal?.kind === 'delete-playlist' && (
        <Modal title="Удалить плейлист?" onClose={() => setModal(null)}>
          <div className="modal-text">Плейлист «{modal.name}» будет удалён. Треки останутся в библиотеке.</div>
          <div className="modal-actions">
            <button className="btn btn-plain" onClick={() => setModal(null)}>Отмена</button>
            <button className="btn btn-danger" onClick={() => deletePlaylist({ id: modal.id, name: modal.name, trackIds: [] })}>Удалить</button>
          </div>
        </Modal>
      )}

      {toast && (
        <div className="toast" role="status">{toast}</div>
      )}
    </div>
  )
}
