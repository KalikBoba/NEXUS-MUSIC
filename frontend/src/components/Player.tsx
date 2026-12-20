import type { CSSProperties } from 'react'
import type { RepeatMode, Track } from '../types'
import { fmtTime } from '../lib/format'
import Cover from './Cover'

type Props = {
  current: Track | null
  playing: boolean
  loading: boolean
  shuffle: boolean
  repeat: RepeatMode
  volume: number
  progress: number
  duration: number
  fullscreen: boolean
  lyricsOpen: boolean
  onTogglePlay: () => void
  onNext: () => void
  onPrevious: () => void
  onToggleShuffle: () => void
  onCycleRepeat: () => void
  onSeek: (v: number) => void
  onVolumeChange: (v: number) => void
  onToggleLyrics: () => void
  onToggleFullscreen: () => void
  onOpenFullscreen: () => void
}

const fill = (value: number, max: number): CSSProperties =>
  ({ '--p': `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }) as CSSProperties

export default function Player({
  current, playing, loading, shuffle, repeat, volume, progress, duration,
  fullscreen, lyricsOpen,
  onTogglePlay, onNext, onPrevious, onToggleShuffle, onCycleRepeat, onSeek, onVolumeChange,
  onToggleLyrics, onToggleFullscreen, onOpenFullscreen,
}: Props) {
  return (
    <footer className={`player ${fullscreen ? 'over' : ''}`}>
      <div className="np" onClick={onOpenFullscreen} title="открыть во весь экран">
        <Cover src={current?.thumbnail} alt={current?.title} size="lg" />
        <div className="np-info">
          <div className="np-name">{current?.title || 'ничего не играет'}</div>
          <div className="np-artist">{current?.artist || 'выберите трек'}</div>
        </div>
      </div>

      <div className="mid">
        <div className="controls">
          <button className={`cbtn ${shuffle ? 'on' : ''}`} onClick={onToggleShuffle} title="перемешать">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 3h5v5" /><path d="M4 20L21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" />
            </svg>
          </button>
          <button className="cbtn" onClick={onPrevious} title="назад">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
              <path d="M6 5h2v14H6zM20 5.5v13L9.5 12z" />
            </svg>
          </button>
          <button className="playbig" onClick={onTogglePlay} disabled={!current || loading} title="играть / пауза">
            {loading ? (
              <span className="spin dark" />
            ) : playing ? (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                <path d="M7 4.5v15l12-7.5z" />
              </svg>
            )}
          </button>
          <button className="cbtn" onClick={onNext} title="вперёд">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
              <path d="M16 5h2v14h-2zM4 5.5v13L14.5 12z" />
            </svg>
          </button>
          <button className={`cbtn ${repeat !== 'off' ? 'on' : ''}`} onClick={onCycleRepeat} title={`повтор: ${repeat === 'off' ? 'выкл' : repeat === 'all' ? 'все' : 'один'}`}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 2l3 3-3 3" /><path d="M4 11V9a4 4 0 014-4h12" /><path d="M7 22l-3-3 3-3" /><path d="M20 13v2a4 4 0 01-4 4H4" />
            </svg>
            {repeat === 'one' && <span style={{ fontSize: 9, marginLeft: -1 }}>1</span>}
          </button>
        </div>
        <div className="prog">
          <span className="time">{fmtTime(progress)}</span>
          <input
            className="range"
            type="range"
            min={0}
            max={duration || 100}
            value={Math.min(progress, duration || 100)}
            onChange={e => onSeek(Number(e.target.value))}
            style={fill(progress, duration || 100)}
            aria-label="Позиция трека"
          />
          <span className="time">{fmtTime(duration)}</span>
        </div>
      </div>

      <div className="side-r">
        <div className="vol">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 010 7" /><path d="M19 6a8.5 8.5 0 010 12" />
          </svg>
          <input
            className="range"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={e => onVolumeChange(Number(e.target.value))}
            style={fill(volume, 1)}
            aria-label="Громкость"
          />
        </div>
        <button className={`pbtn ${lyricsOpen ? 'on' : ''}`} onClick={onToggleLyrics} title="текст песни">Текст</button>
        <button className="cbtn" onClick={onToggleFullscreen} title={fullscreen ? 'свернуть' : 'во весь экран'}>
          {fullscreen ? (
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          )}
        </button>
      </div>
    </footer>
  )
}
