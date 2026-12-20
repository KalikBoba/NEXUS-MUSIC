import type { Settings } from '../types'

type Props = {
  settings: Settings
  onUpdate: (patch: Partial<Settings>) => void
  onPickFolder: () => void
  onUpdateTools: () => void
  updatingTools: boolean
  onTrimCache: () => void
  trimming: boolean
  onClearCache: () => void
  clearingCache: boolean
  onExportPlaylists: () => void
  onImportPlaylists: () => void
}

export default function SettingsPage({
  settings, onUpdate, onPickFolder, onUpdateTools, updatingTools,
  onTrimCache, trimming, onClearCache, clearingCache, onExportPlaylists, onImportPlaylists,
}: Props) {
  return (
    <section className="block settings-page">
      <div className="head">
        <h2>Настройки</h2>
      </div>

      <div className="set-group">
        <div className="set-title">Кэш</div>
        <div className="set-row">
          <div className="set-info">
            <div className="set-label">Лимит размера кэша</div>
            <div className="set-hint">Самые старые файлы удаляются автоматически, когда кэш больше лимита.</div>
          </div>
          <select
            className="set-select"
            value={settings.cacheLimitMB}
            onChange={e => onUpdate({ cacheLimitMB: Number(e.target.value) })}
          >
            <option value={0}>без лимита</option>
            <option value={500}>500 МБ</option>
            <option value={1024}>1 ГБ</option>
            <option value={2048}>2 ГБ</option>
            <option value={5120}>5 ГБ</option>
          </select>
        </div>
        <div className="set-row">
          <div className="set-info">
            <div className="set-label">Очистка</div>
            <div className="set-hint">Можно подчистить кэш под лимит или удалить всё сразу.</div>
          </div>
          <div className="set-actions">
            <button className="btn btn-plain" onClick={onTrimCache} disabled={trimming || settings.cacheLimitMB <= 0}>
              {trimming ? 'чищу...' : 'подчистить'}
            </button>
            <button className="btn btn-plain" onClick={onClearCache} disabled={clearingCache}>
              {clearingCache ? 'очистка...' : 'очистить кэш'}
            </button>
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-title">Загрузки</div>
        <div className="set-row">
          <div className="set-info">
            <div className="set-label">Папка для сохранения треков</div>
            <div className="set-hint ellipsis" title={settings.downloadFolder || undefined}>
              {settings.downloadFolder || 'не выбрана — спросим при каждом сохранении'}
            </div>
          </div>
          <div className="set-actions">
            <button className="btn btn-plain" onClick={onPickFolder}>выбрать...</button>
            {settings.downloadFolder && (
              <button className="btn btn-plain" onClick={() => onUpdate({ downloadFolder: '' })}>сбросить</button>
            )}
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-title">Поведение</div>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.radio}
            onChange={e => onUpdate({ radio: e.target.checked })}
          />
          <span>
            <span className="set-label">Похожие треки</span>
            <span className="set-hint">Когда очередь заканчивается, включать похожие песни.</span>
          </span>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.closeToTray}
            onChange={e => onUpdate({ closeToTray: e.target.checked })}
          />
          <span>
            <span className="set-label">Сворачивать в трей</span>
            <span className="set-hint">Крестик окна прячет плеер в трей, музыка продолжает играть.</span>
          </span>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.autoUpdateTools}
            onChange={e => onUpdate({ autoUpdateTools: e.target.checked })}
          />
          <span>
            <span className="set-label">Обновлять yt-dlp при запуске</span>
            <span className="set-hint">Проверка новой версии при каждом старте плеера.</span>
          </span>
        </label>
        <div className="set-row">
          <div className="set-info">
            <div className="set-label">yt-dlp</div>
            <div className="set-hint">Запасной способ получить аудио, если YouTube меняет API.</div>
          </div>
          <div className="set-actions">
            <button className="btn btn-plain" onClick={onUpdateTools} disabled={updatingTools}>
              {updatingTools ? 'обновляю...' : 'обновить сейчас'}
            </button>
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-title">Плейлисты</div>
        <div className="set-row">
          <div className="set-info">
            <div className="set-label">Экспорт и импорт</div>
            <div className="set-hint">Файл JSON со списком плейлистов и данными треков.</div>
          </div>
          <div className="set-actions">
            <button className="btn btn-plain" onClick={onExportPlaylists}>экспорт</button>
            <button className="btn btn-plain" onClick={onImportPlaylists}>импорт</button>
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-title">Горячие клавиши</div>
        <div className="keys">
          <div><kbd>Space</kbd><span>играть / пауза</span></div>
          <div><kbd>←</kbd> <kbd>→</kbd><span>перемотка на 5 секунд</span></div>
          <div><kbd>Shift</kbd> + <kbd>←</kbd> <kbd>→</kbd><span>перемотка на 30 секунд</span></div>
          <div><kbd>Ctrl</kbd> + <kbd>←</kbd> <kbd>→</kbd><span>громкость</span></div>
          <div><kbd>Ctrl</kbd> + <kbd>F</kbd><span>поиск музыки</span></div>
          <div><kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd><span>играть / пауза даже когда окно скрыто</span></div>
        </div>
      </div>
    </section>
  )
}
