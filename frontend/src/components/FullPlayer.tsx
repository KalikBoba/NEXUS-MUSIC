import { useEffect, useMemo, useRef, useState } from 'react'
import type { Track } from '../types'
import { getLyrics, type LyricsResult } from '../api/music'
import Cover from './Cover'

type Props = {
  track: Track | null
  progress: number
  lyricsOpen: boolean
  onClose: () => void
  onSeek: (v: number) => void
}

type Line = { time: number; text: string }

const lyricsCache = new Map<string, LyricsResult>()

function parseSynced(src: string): Line[] {
  const lines: Line[] = []
  for (const raw of src.split(/\r?\n/)) {
    const m = raw.match(/^((?:\[\d+:\d+(?:[.:]\d+)?\])+)(.*)$/)
    if (!m) continue
    const text = m[2].trim()
    if (!text) continue
    const stamps = m[1].match(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g) || []
    for (const s of stamps) {
      const t = s.match(/\[(\d+):(\d+(?:[.:]\d+)?)\]/)
      if (!t) continue
      const sec = Number(t[1]) * 60 + Number(t[2].replace(':', '.'))
      lines.push({ time: sec, text })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}

export default function FullPlayer({ track, progress, lyricsOpen, onClose, onSeek }: Props) {
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const boxRef = useRef<HTMLDivElement>(null)
  const lineRefs = useRef<(HTMLDivElement | null)[]>([])
  const trackId = track?.id || ''
  const title = track?.title || ''
  const artist = track?.artist || ''
  const trackDuration = track?.duration || 0

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    setLyrics(null)
    setError('')
    if (!lyricsOpen || !trackId) return
    const hit = lyricsCache.get(trackId)
    if (hit) {
      setLyrics(hit)
      return
    }
    let alive = true
    setLoading(true)
    getLyrics(title, artist, trackDuration)
      .then(res => {
        lyricsCache.set(trackId, res)
        if (alive) setLyrics(res)
      })
      .catch(e => {
        if (alive) setError(e instanceof Error ? e.message : 'Не удалось загрузить текст')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => { alive = false }
  }, [lyricsOpen, trackId, title, artist, trackDuration])

  const lines = useMemo(() => (lyrics?.synced ? parseSynced(lyrics.synced) : []), [lyrics])

  const active = useMemo(() => {
    let idx = -1
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= progress + 0.25) idx = i
      else break
    }
    return idx
  }, [lines, progress])

  useEffect(() => {
    if (!lyricsOpen || active < 0) return
    const el = lineRefs.current[active]
    const box = boxRef.current
    if (!el || !box) return
    box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' })
  }, [active, lyricsOpen])

  return (
    <div className="fs">
      <div
        className="fs-bg"
        style={track?.thumbnail ? { backgroundImage: `url(${track.thumbnail})` } : undefined}
      />
      <div className="fs-top">
        <button className="fs-btn" onClick={onClose}>‹ свернуть</button>
        <span className="fs-hint">Esc</span>
      </div>

      {!track ? (
        <div className="fs-empty">Ничего не воспроизводится. Включите трек в поиске или библиотеке.</div>
      ) : (
        <div className={`fs-body ${lyricsOpen ? 'with-lyrics' : ''}`}>
          <div className="fs-left">
            <div className="fs-cover">
              <Cover src={track.thumbnail} alt={track.title} size="xl" />
            </div>
            <div className="fs-title">{track.title}</div>
            <div className="fs-artist">{track.artist || 'неизвестный исполнитель'}</div>
          </div>

          {lyricsOpen && (
            <div className="fs-lyrics" ref={boxRef}>
              {loading && <div className="fs-note">загружаю текст...</div>}
              {!loading && error && <div className="fs-note">{error}</div>}
              {!loading && !error && lyrics?.instrumental && (
                <div className="fs-note">Инструментальная композиция</div>
              )}
              {!loading && !error && lyrics && !lyrics.instrumental && lines.length > 0 && (
                <div className="lrc">
                  {lines.map((l, i) => (
                    <div
                      key={i}
                      ref={el => { lineRefs.current[i] = el }}
                      className={`lrc-line ${i === active ? 'on' : ''} ${i < active ? 'past' : ''}`}
                      onClick={() => onSeek(l.time)}
                    >
                      {l.text}
                    </div>
                  ))}
                </div>
              )}
              {!loading && !error && lyrics && !lyrics.instrumental && lines.length === 0 && lyrics.plain && (
                <div className="lrc-plain">
                  {lyrics.plain.split('\n').map((p, i) => (
                    p.trim() === '' ? <div key={i} className="lrc-gap" /> : <div key={i}>{p}</div>
                  ))}
                </div>
              )}
              {!loading && !error && lyrics && !lyrics.instrumental && lines.length === 0 && !lyrics.plain && (
                <div className="fs-note">Текст не найден</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
