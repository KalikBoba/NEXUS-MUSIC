import { useState, type ReactNode } from 'react'
import type { Playlist } from '../types'
import Reel from './Reel'

export type Page = 'home' | 'search' | 'library' | 'favorites' | 'playlist' | 'queue' | 'settings'

type Props = {
  page: Page
  playlists: Playlist[]
  activePlaylistId: string | null
  user: string
  toolsReady: boolean
  toolsMessage: string
  queueCount: number
  onNavigate: (page: Page) => void
  onOpenPlaylist: (id: string) => void
  onNewPlaylist: () => void
  onDeletePlaylist: (pl: Playlist) => void
  onDropTrackToPlaylist: (trackId: string, playlistId: string) => void
  onExportPlaylists: () => void
  onImportPlaylists: () => void
  onLogout: () => void
}

const icons: Record<string, ReactNode> = {
  search: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="11" cy="11" r="6.5" /><path d="M19.5 19.5l-3.5-3.5" />
    </svg>
  ),
  home: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 10.5L12 3.5l8.5 7" /><path d="M5.5 9.5V20.5h5v-5.5h3v5.5h5V9.5" />
    </svg>
  ),
  library: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 5v14M9.5 5v14M14 6.5l4.5-1v12l-4.5 1z" />
    </svg>
  ),
  favorites: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19.5l-1.2-1.1C6.3 14.5 3.5 12 3.5 8.8 3.5 6.3 5.5 4.5 8 4.5c1.5 0 2.9.7 4 1.9 1.1-1.2 2.5-1.9 4-1.9 2.5 0 4.5 1.8 4.5 4.3 0 3.2-2.8 5.7-7.3 9.6z" />
    </svg>
  ),
  queue: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6h11M4 12h11M4 18h7" /><path d="M17 15v6l4-3z" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
    </svg>
  ),
  note: (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 18V5.5l10-1.5v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  ),
}

export default function Sidebar({
  page, playlists, activePlaylistId, user, toolsReady, toolsMessage, queueCount,
  onNavigate, onOpenPlaylist, onNewPlaylist, onDeletePlaylist,
  onDropTrackToPlaylist, onExportPlaylists, onImportPlaylists, onLogout,
}: Props) {
  const [dragOver, setDragOver] = useState<string | null>(null)

  return (
    <aside className="side">
      <div className="brand">
        <div className="brand-mark"><Reel size={24} /></div>
        <div className="brand-name">Nexus<span>music</span></div>
      </div>

      <button className={`nav ${page === 'home' ? 'on' : ''}`} onClick={() => onNavigate('home')}>
        {icons.home} <span className="nav-label">Главная</span>
      </button>
      <button className={`nav ${page === 'search' ? 'on' : ''}`} onClick={() => onNavigate('search')}>
        {icons.search} <span className="nav-label">Поиск</span>
      </button>
      <button className={`nav ${page === 'library' ? 'on' : ''}`} onClick={() => onNavigate('library')}>
        {icons.library} <span className="nav-label">Библиотека</span>
      </button>
      <button className={`nav ${page === 'favorites' ? 'on' : ''}`} onClick={() => onNavigate('favorites')}>
        {icons.favorites} <span className="nav-label">Избранное</span>
      </button>
      <button className={`nav ${page === 'queue' ? 'on' : ''}`} onClick={() => onNavigate('queue')}>
        {icons.queue} <span className="nav-label">Очередь</span>
        {queueCount > 0 && <span className="nav-badge">{queueCount}</span>}
      </button>

      <div className="side-title side-title-row">
        <span>Плейлисты</span>
        <span className="pl-io">
          <button onClick={onExportPlaylists} title="экспорт плейлистов">экспорт</button>
          <button onClick={onImportPlaylists} title="импорт плейлистов">импорт</button>
        </span>
      </div>
      {playlists.map(pl => (
        <div
          className={`pl-row ${dragOver === pl.id ? 'drag-over' : ''}`}
          key={pl.id}
          onDragOver={e => {
            if (e.dataTransfer.types.includes('text/nexus-track')) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              setDragOver(pl.id)
            }
          }}
          onDragLeave={() => setDragOver(cur => (cur === pl.id ? null : cur))}
          onDrop={e => {
            const id = e.dataTransfer.getData('text/nexus-track')
            setDragOver(null)
            if (id) {
              e.preventDefault()
              onDropTrackToPlaylist(id, pl.id)
            }
          }}
        >
          <button
            className={`nav ${page === 'playlist' && activePlaylistId === pl.id ? 'on' : ''}`}
            onClick={() => onOpenPlaylist(pl.id)}
            title={pl.name}
          >
            {icons.note} <span className="nav-label ellipsis">{pl.name}</span>
          </button>
          <button className="pl-del" onClick={() => onDeletePlaylist(pl)} title="Удалить плейлист">×</button>
        </div>
      ))}
      <button className="nav nav-add" onClick={onNewPlaylist}>
        {icons.plus} <span className="nav-label">Новый плейлист</span>
      </button>

      <div className="me">
        <div className="ava">{user.slice(0, 1).toUpperCase()}</div>
        <div className="me-info">
          <div className="me-name ellipsis">{user}</div>
          <div className="me-sub ellipsis" title={toolsMessage}>
            <span className={`dot ${toolsReady ? '' : 'wait'}`} />
            <span className="ellipsis">{toolsReady ? 'готово' : (toolsMessage || 'подготовка...')}</span>
          </div>
        </div>
        <button className="logout" onClick={onLogout} title="Выйти">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14.5 4.5h3a2 2 0 012 2v11a2 2 0 01-2 2h-3" /><path d="M9.5 16.5L5 12l4.5-4.5" /><path d="M5 12h10" />
          </svg>
        </button>
      </div>
      <button className={`nav ${page === 'settings' ? 'on' : ''}`} onClick={() => onNavigate('settings')}>
        {icons.settings} <span className="nav-label">Настройки</span>
      </button>
      <div className="ver">v0.4</div>
    </aside>
  )
}
