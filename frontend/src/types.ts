export type Track = {
  id: string
  title: string
  artist: string
  url: string
  duration: number
  thumbnail?: string
  cached?: boolean
}

export type Playlist = {
  id: string
  name: string
  trackIds: string[]
}

export type RepeatMode = 'off' | 'all' | 'one'

export type Settings = {
  cacheLimitMB: number
  downloadFolder: string
  autoUpdateTools: boolean
  radio: boolean
  closeToTray: boolean
}
