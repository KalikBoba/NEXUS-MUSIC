import type { Track } from '../types'
import { fmtTime, plural } from '../lib/format'
import Cover from './Cover'

type Props = {
  queue: Track[]
  currentId: string | null
  playing: boolean
  loadingId: string | null
  onPlay: (track: Track) => void
  onMove: (index: number, delta: number) => void
  onRemove: (id: string) => void
  onClear: () => void
}

export default function QueuePage({
  queue, currentId, playing, loadingId, onPlay, onMove, onRemove, onClear,
}: Props) {
  return (
    <section className="block queue-page">
      <div className="head">
        <h2>Очередь</h2>
        <div className="head-right">
          <span className="count">{queue.length} {plural(queue.length, 'трек', 'трека', 'треков')}</span>
          {queue.length > 0 && (
            <button className="link-btn" onClick={onClear} disabled={queue.length <= 1}>очистить</button>
          )}
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="empty">
          <b>Очередь пуста</b>
          Включите трек из библиотеки или поиска — список появится здесь.
        </div>
      ) : (
        <div className="list">
          {queue.map((track, index) => {
            const isCurrent = currentId === track.id
            const isLoading = loadingId === track.id
            return (
              <div className={`row ${isCurrent ? 'on' : ''}`} key={`${track.id}-${index}`}>
                <button className="play" onClick={() => onPlay(track)} disabled={isLoading} title={isCurrent && playing ? 'пауза' : 'играть'}>
                  {isLoading ? (
                    <span className="spin" />
                  ) : (
                    <>
                      <span className="num">{index + 1}</span>
                      <span className="ico">
                        {isCurrent && playing ? (
                          <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
                            <rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />
                          </svg>
                        ) : (
                          <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
                            <path d="M7 4.5v15l12-7.5z" />
                          </svg>
                        )}
                      </span>
                    </>
                  )}
                </button>
                <Cover src={track.thumbnail} alt={track.title} size="md" />
                <div className="info">
                  <div className="name">{track.title}</div>
                  <div className="artist">{track.artist || 'неизвестный исполнитель'}</div>
                </div>
                {track.duration > 0 && <span className="dur">{fmtTime(track.duration)}</span>}
                <div className="q-act">
                  <button className="q-btn" onClick={() => onMove(index, -1)} disabled={index === 0} title="выше">↑</button>
                  <button className="q-btn" onClick={() => onMove(index, 1)} disabled={index === queue.length - 1} title="ниже">↓</button>
                  <button className="q-btn q-del" onClick={() => onRemove(track.id)} disabled={isCurrent} title="убрать из очереди">×</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
