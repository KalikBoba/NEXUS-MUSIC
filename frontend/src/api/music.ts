import { MusicService } from '../../bindings/nexus-music/internal/service'

export type YTTrack = {
  id: string
  title: string
  artist: string
  duration: number
  thumbnail?: string
  url?: string
  cached_path?: string
}

export type CacheItem = {
  id: string
  title?: string
  artist?: string
  duration?: number
  path: string
  size: number
}

export type AuthStatus = {
  registered: boolean
  login: string
}

export type ToolsState = {
  ready: boolean
  message: string
}

export type LyricsResult = {
  synced: string
  plain: string
  instrumental: boolean
}

function pick<T = unknown>(obj: unknown, ...keys: string[]): T | undefined {
  if (!obj || typeof obj !== 'object') return undefined
  const rec = obj as Record<string, unknown>
  for (const k of keys) {
    if (rec[k] !== undefined && rec[k] !== null) return rec[k] as T
  }
  return undefined
}

function toTrack(res: unknown): YTTrack {
  const id = String(pick(res, 'id') ?? '')
  const thumb = String(pick(res, 'thumbnail', 'Thumbnail') ?? '')
  return {
    id,
    title: String(pick(res, 'title', 'Title') ?? ''),
    artist: String(pick(res, 'artist', 'Artist') ?? ''),
    duration: Number(pick(res, 'duration', 'Duration') ?? 0) || 0,
    thumbnail: thumb || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''),
    url: String(pick(res, 'url', 'URL', 'Url') ?? ''),
    cached_path: String(pick(res, 'cached_path', 'cachedPath', 'CachedPath') ?? ''),
  }
}

export async function searchMusic(query: string, limit = 10): Promise<YTTrack[]> {
  const res = await MusicService.SearchMusic(query, limit)
  if (!Array.isArray(res)) return []
  return res.map(toTrack).filter(t => t.id !== '')
}

export async function playMusic(videoID: string): Promise<YTTrack> {
  const res = await MusicService.PlayMusic(videoID)
  if (!res) throw new Error('Трек не найден')
  return toTrack(res)
}

export async function refreshAudio(videoID: string): Promise<YTTrack> {
  const res = await MusicService.RefreshAudio(videoID)
  if (!res) throw new Error('Трек не найден')
  return toTrack(res)
}

export async function downloadMusic(videoID: string): Promise<YTTrack> {
  const res = await MusicService.DownloadMusic(videoID)
  if (!res) throw new Error('Не удалось скачать трек')
  return toTrack(res)
}

export async function cacheList(): Promise<CacheItem[]> {
  const res = await MusicService.CacheList()
  if (!Array.isArray(res)) return []
  return res.map(item => ({
    id: String(pick(item, 'id') ?? ''),
    title: String(pick(item, 'title') ?? ''),
    artist: String(pick(item, 'artist') ?? ''),
    duration: Number(pick(item, 'duration') ?? 0) || 0,
    path: String(pick(item, 'path') ?? ''),
    size: Number(pick(item, 'size') ?? 0) || 0,
  }))
}

export async function cacheClear(): Promise<number> {
  return Number(await MusicService.CacheClear()) || 0
}

export async function authStatus(): Promise<AuthStatus> {
  try {
    const res = await MusicService.AuthStatus()
    const login = pick<string>(res, 'login', 'Login') ?? ''
    const registered = Boolean(pick<boolean>(res, 'registered', 'Registered'))
    return { registered, login }
  } catch {
    return { registered: false, login: '' }
  }
}

export async function register(login: string, password: string): Promise<string> {
  const res = await MusicService.Register(login, password)
  if (!res) throw new Error('Не удалось создать аккаунт')
  return res
}

export async function login(loginName: string, password: string): Promise<boolean> {
  return !!(await MusicService.Login(loginName, password))
}

export async function autoLogin(): Promise<string> {
  try {
    return (await MusicService.AutoLogin()) ?? ''
  } catch {
    return ''
  }
}

export async function logout(): Promise<void> {
  try {
    await MusicService.Logout()
  } catch {
  }
}

export async function getLyrics(title: string, artist: string, duration: number): Promise<LyricsResult> {
  const res = await MusicService.Lyrics(title, artist, Math.round(duration || 0))
  return {
    synced: String(pick(res, 'synced') ?? ''),
    plain: String(pick(res, 'plain') ?? ''),
    instrumental: Boolean(pick(res, 'instrumental')),
  }
}

export async function saveTrack(videoID: string, title: string, artist: string, folder: string): Promise<string> {
  return String((await MusicService.SaveTrack(videoID, title, artist, folder)) ?? '')
}

export async function pickFolder(): Promise<string> {
  return String((await MusicService.PickFolder()) ?? '')
}

export async function cacheTrim(limitMB: number): Promise<number> {
  return Number(await MusicService.CacheTrim(limitMB)) || 0
}

export async function relatedTracks(videoID: string, artist: string, limit = 8): Promise<YTTrack[]> {
  const res = await MusicService.RelatedTracks(videoID, artist, limit)
  if (!Array.isArray(res)) return []
  return res.map(toTrack).filter(t => t.id !== '')
}

export async function updateTools(): Promise<string> {
  return String((await MusicService.UpdateTools()) ?? '')
}

export async function saveText(defaultName: string, content: string): Promise<string> {
  return String((await MusicService.SaveText(defaultName, content)) ?? '')
}

export async function importText(): Promise<string> {
  return String((await MusicService.ImportText()) ?? '')
}

export async function setCloseToTray(on: boolean): Promise<void> {
  try {
    await MusicService.SetCloseToTray(on)
  } catch {
  }
}

export async function toolsState(): Promise<ToolsState> {
  try {
    const res = await MusicService.ToolsState()
    return {
      ready: Boolean(pick<boolean>(res, 'ready', 'Ready')),
      message: String(pick<string>(res, 'message', 'Message') ?? ''),
    }
  } catch {
    return { ready: true, message: 'Готово' }
  }
}
