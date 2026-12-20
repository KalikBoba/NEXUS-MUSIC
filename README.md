# NEXUS MUSIC

Десктопный музыкальный плеер: **Wails v3** (Go) + **React/TypeScript** (Vite) + **Rust** sidecar (`rust-core`) для поиска, получения аудио, кэша и локальной авторизации.

## Возможности

- Поиск только музыки через YouTube Music (песни и клипы), воспроизведение через локальный прокси
- Библиотека, избранное, плейлисты: перетаскивание треков в плейлисты и сортировка перетаскиванием
- Экспорт и импорт плейлистов в JSON
- Очередь воспроизведения: «играть следующим», перемещение и удаление треков
- История прослушиваний («Недавно слушал» на главной)
- Похожие треки: когда очередь заканчивается, включается радио
- Полноэкранный плеер и текст песни (LRCLIB, синхронизация, подсветка строки)
- Сохранение трека в MP3 (ffmpeg, 320 kbps) в выбранную папку или через диалог
- Кэш с настраиваемым лимитом размера, автоочистка старых файлов
- Горячие клавиши: Space, ←/→, Shift+←/→, Ctrl+←/→, Ctrl+F
- Медиа-клавиши (Windows SMTC), сворачивание в трей, глобальные Ctrl+Alt+Space / ← / →
- Настройки: лимит кэша, папка загрузок, радио, трей, автообновление yt-dlp

## Структура проекта

```
NEXUS-MUSIC/
├── main.go                  # точка входа Wails (окно, сервисы, медиа-сервер, embed фронтенда)
├── console_windows.go       # скрытие консоли на Windows
├── console_other.go         # заглушка для остальных ОС
├── go.mod / go.sum
├── Taskfile.yml             # build / dev / core:build / package
│
├── internal/
│   ├── service/             # Wails-сервисы (MusicService)
│   ├── rustcore/            # клиент к sidecar: поиск, ссылки, кэш, авторизация
│       ├── media/               # локальный HTTP-сервер: файлы кэша и прокси аудио-потока
│       ├── service/             # Wails-сервисы: музыка, текст (LRCLIB), сохранение MP3, диалоги
│   ├── paths/               # каталоги данных (совпадают с rust-core)
│   └── tools/               # фоновая автозагрузка yt-dlp и ffmpeg (Windows)
│
├── rust-core/               # sidecar на Rust (CLI: search, get-audio, stream-url, auth ...)
│   ├── Cargo.toml
│   └── src/
│
├── frontend/                # React + TS + Vite
│   ├── index.html
│   ├── public/              # favicon, шрифт
│   └── src/
│       ├── main.tsx
│       ├── App.tsx          # проверка входа, опрос статуса инструментов
│       ├── components/      # MusicApp, Sidebar, Topbar, TrackList, SearchPage, Player, FullPlayer, QueuePage, SettingsPage, Cover, Modal ...
│       ├── api/             # обёртки над Wails bindings (music.ts)
│       ├── lib/             # storage.ts (localStorage), format.ts
│       ├── styles/          # app.css
│       └── types.ts
│
└── build/                   # ресурсы сборки Wails
```

Генерируемое и не хранящееся в git: `bin/`, `frontend/dist/`, `frontend/node_modules/`, `frontend/bindings/`, `rust-core/target/`, `.task/`.

## Требования

- Go (версия из `go.mod`), Node.js + npm
- Rust (cargo) — для `rust-core`
- [Wails v3 CLI](https://v3.wails.io/) (`wails3`) и [Task](https://taskfile.dev/)

## Запуск и сборка

```bash
# режим разработки (соберёт rust-core, сгенерирует bindings, поднимет Vite)
task dev

# продакшн-сборка: bin/nexus-music(.exe) + bin/rust-core(.exe)
task build

# только sidecar
task core:build
```

Bindings (`frontend/bindings`) создаются автоматически задачей `common:generate:bindings`.
Вручную: `wails3 generate bindings -ts -i`.

## Как устроено взаимодействие

```
React (frontend/src/api) ──Wails bindings──▶ internal/service.MusicService
                                                   │
                                                   ▼
                                     internal/rustcore ──exec──▶ rust-core(.exe)
                                                   │                 │
                                                   ▼                 ▼
                                        internal/media          youtubei API (быстро)
                                        (127.0.0.1)            yt-dlp (резерв)
```

### Скорость

- **Поиск** — прямой запрос к внутреннему API YouTube (`youtubei/v1/search`, клиент WEB): ~1 с.
  Результаты кэшируются в памяти на 10 минут. При ошибке — резервный путь через `yt-dlp`.
- **Ссылка на аудио** — `youtubei/v1/player`, клиент IOS: ~0.4 с (вместо 20+ с у `yt-dlp`).
  Ссылки кэшируются в памяти на 45 минут; после поиска ссылки первых трёх треков готовятся заранее.
- **Воспроизведение** — WebView не может играть ссылки googlevideo напрямую, поэтому
  `internal/media` проксирует поток через `127.0.0.1` (нужный User-Agent, Range-запросы частями до 1 МБ).
- **Кэш** — пока трек играет, он скачивается в файловый кэш в фоне. Если сервер YouTube
  не отдаёт файл частями, используется ссылка от `yt-dlp` (клиент `visionos`, ~3 с).
  Готовый файл раздаётся тем же локальным сервером; при обрыве потока плеер сам переходит
  на файл кэша с сохранением позиции.

### Похожие треки и кэш

- **Похожие треки** — `rust-core related <id>`: запрос `youtubei/v1/next` с радиоплейлистом `RDAMVM<id>`;
  при ошибке — поиск по исполнителю.
- **Лимит кэша** — `rust-core cache-trim --limit-mb N`: удаляет самые старые аудиофайлы, пока размер
  кэша не станет меньше лимита. Лимит задаётся в настройках плеера.
- **Обновление yt-dlp** — `tools.UpdateTools`: сравнивает размер локального файла с последним релизом
  и скачивает новую версию. Вызывается при запуске (можно отключить в настройках) или вручную.

### Файлы данных

- Аудио-кэш и метаданные `<id>.json`: `%APPDATA%\nexus-music\cache` (Windows),
  `~/.local/share/nexus-music/cache` (Linux), `~/Library/Application Support/nexus-music/cache` (macOS).
- Аккаунт: `%APPDATA%\nexus-music\account.json` — пароль хранится как Argon2-хеш.
  Вход выполняется через stdin (пароль не попадает в аргументы процесса).
  Аккаунт создаётся при первом запуске (локально, только на этом компьютере).
- Утилиты: `%LOCALAPPDATA%\nexus-music\bin\` (Windows) — `tools` и `rust-core` используют один путь.

## Сборка на GitHub

Workflow `.github/workflows/build.yml` собирает `nexus-music.exe` и `rust-core.exe` на `windows-latest`
при каждом push и складывает их в артефакт `nexus-music-windows`.

## Метаданные приложения

Название, идентификатор и копирайт лежат в `build/config.yml`. После правки выполните
`wails3 task common:update:build-assets`, чтобы обновить `build/windows/info.json`, `Info.plist` и т.д.
