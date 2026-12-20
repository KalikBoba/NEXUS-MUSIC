import type { YTTrack } from '../api/music'
import { fmtTime } from '../lib/format'
import Cover from './Cover'

type Props = {
  query: string
  onQueryChange: (v: string) => void
  onSearch: () => void
  searching: boolean
  error: string | null
  results: YTTrack[]
  loadingTrackId: string | null
  onPlay: (item: YTTrack) => void
  onClearCache: () => void
  clearingCache: boolean
}

export default function SearchPage({
  query, onQueryChange, onSearch, searching, error, results,
  loadingTrackId, onPlay, onClearCache, clearingCache,
}: Props) {
  return (
    <section className="block search-page">
      <div className="head">
        <h2>Поиск по YouTube</h2>
        <button className="link-btn" onClick={onClearCache} disabled={clearingCache}>
          {clearingCache ? 'очистка...' : 'очистить кэш'}
        </button>
      </div>

      <div className="search-form">
        <div className="search-input">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="11" cy="11" r="6.5" /><path d="M19.5 19.5l-3.5-3.5" />
          </svg>
          <input
            placeholder="название песни или исполнителя"
            value={query}
            onChange={e => onQueryChange(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && onSearch()}
            autoFocus
          />
        </div>
        <button className="btn" onClick={onSearch} disabled={searching}>
          {searching ? <><span className="spin dark" /> ищу...</> : 'Найти'}
        </button>
      </div>

      {error && <div className="err-box">{error}</div>}

      {searching && results.length === 0 && (
        <div className="list">
          {[0, 1, 2, 3].map(i => (
            <div className="sk-row" key={i}>
              <div className="sk sk-cover" />
              <div className="sk-lines">
                <div className="sk sk-line" style={{ width: `${60 - i * 7}%` }} />
                <div className="sk sk-line" style={{ width: `${28 + i * 4}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {results.length > 0 && (
        <div className="list">
          {results.map(item => {
            const isLoading = loadingTrackId === item.id
            return (
              <div className="row" key={item.id}>
                <button className="play" onClick={() => onPlay(item)} disabled={!!loadingTrackId} title="играть">
                  {isLoading ? (
                    <span className="spin" />
                  ) : (
                    <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
                      <path d="M7 4.5v15l12-7.5z" />
                    </svg>
                  )}
                </button>
                <Cover src={item.thumbnail} alt={item.title} size="md" />
                <div className="info">
                  <div className="name">{item.title}</div>
                  <div className="artist">{item.artist || 'неизвестный исполнитель'}</div>
                </div>
                {item.duration > 0 && <span className="dur">{fmtTime(item.duration)}</span>}
              </div>
            )
          })}
        </div>
      )}

      {!searching && !error && results.length === 0 && (
        <div className="empty">
          <b>Здесь появятся результаты</b>
          Введите запрос и нажмите Enter.
        </div>
      )}
    </section>
  )
}
