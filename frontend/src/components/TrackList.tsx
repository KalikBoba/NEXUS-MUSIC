import { useState, type DragEvent } from 'react'
import type { Playlist, Track } from '../types'
import { fmtTime } from '../lib/format'
import Cover from './Cover'

type Props = {
  tracks: Track[]
  currentId: string | null
  playing: boolean
  loadingId: string | null
  favorites: string[]
  playlists: Playlist[]
  emptyTitle: string
  emptyText: string
  onPlay: (track: Track) => void
  onToggleFavorite: (id: string) => void
  onToggleInPlaylist: (trackId: string, playlistId: string) => void
  onPlayNext?: (track: Track) => void
  onDownload?: (track: Track) => void
  downloadingId?: string | null
  onReorder?: (fromId: string, toId: string) => void
}

function PlayIcon({ playing }: { playing: boolean }) {
  if (playing) {
    return (
      <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
        <rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
      <path d="M7 4.5v15l12-7.5z" />
    </svg>
  )
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19.5l-1.2-1.1C6.3 14.5 3.5 12 3.5 8.8 3.5 6.3 5.5 4.5 8 4.5c1.5 0 2.9.7 4 1.9 1.1-1.2 2.5-1.9 4-1.9 2.5 0 4.5 1.8 4.5 4.3 0 3.2-2.8 5.7-7.3 9.6z" />
    </svg>
  )
}

export default function TrackList({
  tracks, currentId, playing, loadingId, favorites, playlists,
  emptyTitle, emptyText, onPlay, onToggleFavorite, onToggleInPlaylist,
  onPlayNext, onDownload, downloadingId, onReorder,
}: Props) {
  const [dragOverId, setDragOverId] = useState<string | null>(null)

  if (tracks.length === 0) {
    return (
      <div className="empty">
        <b>{emptyTitle}</b>
        {emptyText}
      </div>
    )
  }

  const handleDragStart = (e: DragEvent<HTMLDivElement>, track: Track) => {
    e.dataTransfer.setData('text/nexus-track', track.id)
    e.dataTransfer.effectAllowed = 'copyMove'
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>, track: Track) => {
    if (!onReorder) return
    if (!e.dataTransfer.types.includes('text/nexus-track')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverId !== track.id) setDragOverId(track.id)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>, track: Track) => {
    if (!onReorder) return
    const id = e.dataTransfer.getData('text/nexus-track')
    setDragOverId(null)
    if (!id || id === track.id) return
    e.preventDefault()
    onReorder(id, track.id)
  }

  return (
    <div className="list">
      {tracks.map((track, index) => {
        const isCurrent = currentId === track.id
        const isLoading = loadingId === track.id
        const isFav = favorites.includes(track.id)
        const isDownloading = downloadingId === track.id
        return (
          <div
            className={`row ${isCurrent ? 'on' : ''} ${dragOverId === track.id ? 'drag-over' : ''}`}
            key={track.id}
            draggable
            onDragStart={e => handleDragStart(e, track)}
            onDragOver={e => handleDragOver(e, track)}
            onDragLeave={() => setDragOverId(cur => (cur === track.id ? null : cur))}
            onDrop={e => handleDrop(e, track)}
            onDragEnd={() => setDragOverId(null)}
          >
            <button className="play" onClick={() => onPlay(track)} disabled={isLoading} title={isCurrent && playing ? 'пауза' : 'играть'}>
              {isLoading ? (
                <span className="spin" />
              ) : (
                <>
                  <span className="num">{index + 1}</span>
                  <span className="ico"><PlayIcon playing={isCurrent && playing} /></span>
                </>
              )}
            </button>

            <Cover src={track.thumbnail} alt={track.title} size="md" />

            <div className="info">
              <div className="name">{track.title}</div>
              <div className="artist">{track.artist || 'неизвестный исполнитель'}</div>
            </div>

            {track.cached && <span className="tag">в кэше</span>}
            {track.duration > 0 && <span className="dur">{fmtTime(track.duration)}</span>}

            {onPlayNext && (
              <button
                className="row-act"
                onClick={() => onPlayNext(track)}
                title="играть следующим"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 6h9M4 12h9M4 18h9" /><path d="M16 9v10l5-5z" />
                </svg>
              </button>
            )}

            {onDownload && (
              <button
                className="row-act"
                onClick={() => onDownload(track)}
                disabled={isDownloading}
                title="сохранить трек"
              >
                {isDownloading ? (
                  <span className="spin" />
                ) : (
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v11" /><path d="M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19.5h14" />
                  </svg>
                )}
              </button>
            )}

            <button
              className={`star ${isFav ? 'on' : ''}`}
              onClick={() => onToggleFavorite(track.id)}
              title={isFav ? 'убрать из избранного' : 'в избранное'}
            >
              <Heart filled={isFav} />
            </button>

            {playlists.length > 0 && (
              <select
                className="pl-pick"
                value=""
                onChange={e => {
                  const value = e.target.value
                  if (value) {
                    onToggleInPlaylist(track.id, value)
                    e.target.value = ''
                  }
                }}
                title="добавить в плейлист"
              >
                <option value="">в плейлист</option>
                {playlists.map(pl => (
                  <option key={pl.id} value={pl.id}>
                    {pl.trackIds.includes(track.id) ? '• ' : ''}{pl.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )
      })}
    </div>
  )
}
