//go:build windows

package main

import (
	"os"
	"path/filepath"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2"
)

func alert(msg string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	box := user32.NewProc("MessageBoxW")
	t, _ := syscall.UTF16PtrFromString("Moa Adventure")
	m, _ := syscall.UTF16PtrFromString(msg)
	box.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
}

func main() {
	url, err := serve()
	if err != nil {
		alert("Não foi possível iniciar o jogo: as portas 47823-47825 estão ocupadas.")
		return
	}
	data := filepath.Join(os.Getenv("LOCALAPPDATA"), "MoaAdventure")
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     false,
		AutoFocus: true,
		DataPath:  data,
		WindowOptions: webview2.WindowOptions{
			Title:  "Moa Adventure",
			Width:  480,
			Height: 860,
			IconId: 1, // ícone embutido (rsrc)
			Center: true,
		},
	})
	if w == nil {
		alert("Este jogo precisa do Microsoft Edge WebView2 Runtime.\n\nInstale em: https://go.microsoft.com/fwlink/p/?LinkId=2124703\n(já vem no Windows 11 e na maioria dos Windows 10).")
		return
	}
	defer w.Destroy()
	w.SetSize(480, 860, webview2.HintNone)
	w.Navigate(url)
	w.Run()
}
