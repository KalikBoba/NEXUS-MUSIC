type Props = {
  search: string
  onSearchChange: (v: string) => void
  onOpenSearch: () => void
}

export default function Topbar({ search, onSearchChange, onOpenSearch }: Props) {
  return (
    <header className="top">
      <div className="top-search">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <circle cx="11" cy="11" r="6.5" /><path d="M19.5 19.5l-3.5-3.5" />
        </svg>
        <input
          placeholder="поиск в библиотеке"
          value={search}
          onChange={e => onSearchChange(e.target.value)}
        />
      </div>
      <button className="btn" onClick={onOpenSearch}>Найти музыку</button>
    </header>
  )
}
