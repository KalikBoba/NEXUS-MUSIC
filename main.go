package main

import (
	"embed"
	"log"
	"runtime"

	"nexus-music/internal/media"
	"nexus-music/internal/paths"
	"nexus-music/internal/rustcore"
	"nexus-music/internal/service"
	"nexus-music/internal/tools"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var trayIcon []byte

func main() {
	go func() {
		if err := tools.EnsureTools(); err != nil {
			log.Printf("[NEXUS] ошибка подготовки инструментов: %v", err)
		}
	}()

	if runtime.GOOS == "windows" {
		hideConsole()
	}

	mediaSrv, err := media.Start(paths.CacheDir())
	if err != nil {
		log.Printf("[NEXUS] медиа-сервер не запущен: %v", err)
	} else {
		defer mediaSrv.Close()
		mediaSrv.SetFallbackResolver(func(id string) (string, error) {
			return rustcore.YtdlpURL(id)
		})
	}

	svc := &service.MusicService{Media: mediaSrv}
	service.CloseToTray.Store(true)

	app := application.New(application.Options{
		Name:        "NEXUS-MUSIC",
		Description: "Your music. Your space.",
		Services: []application.Service{
			application.NewService(svc),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	window := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "NEXUS MUSIC",
		Width:     1080,
		Height:    680,
		MinWidth:  880,
		MinHeight: 560,
		Mac: application.MacWindow{
			InvisibleTitleBarHeight: 50,
			Backdrop:                application.MacBackdropTranslucent,
			TitleBar:                application.MacTitleBarHiddenInset,
		},
		BackgroundColour: application.NewRGB(6, 13, 31),
		URL:              "/",
	})

	window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if service.CloseToTray.Load() {
			e.Cancel()
			window.Hide()
		}
	})

	toggleWindow := func() {
		if window.IsVisible() {
			window.Hide()
			return
		}
		window.Show()
		window.Focus()
	}

	tray := app.SystemTray.New()
	tray.SetIcon(trayIcon)
	tray.SetTooltip("NEXUS MUSIC")
	trayMenu := application.NewMenu()
	trayMenu.Add("Показать / скрыть").OnClick(func(*application.Context) { toggleWindow() })
	trayMenu.AddSeparator()
	trayMenu.Add("Играть / пауза").OnClick(func(*application.Context) { app.Event.Emit("tray:playpause") })
	trayMenu.Add("Следующий трек").OnClick(func(*application.Context) { app.Event.Emit("tray:next") })
	trayMenu.Add("Предыдущий трек").OnClick(func(*application.Context) { app.Event.Emit("tray:prev") })
	trayMenu.AddSeparator()
	trayMenu.Add("Выход").OnClick(func(*application.Context) { app.Quit() })
	tray.SetMenu(trayMenu)
	tray.OnClick(func() { toggleWindow() })
	tray.OnDoubleClick(func() { toggleWindow() })
	tray.Show()

	_ = app.GlobalShortcut.Register("Ctrl+Alt+Space", func() { app.Event.Emit("tray:playpause") })
	_ = app.GlobalShortcut.Register("Ctrl+Alt+Right", func() { app.Event.Emit("tray:next") })
	_ = app.GlobalShortcut.Register("Ctrl+Alt+Left", func() { app.Event.Emit("tray:prev") })

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
