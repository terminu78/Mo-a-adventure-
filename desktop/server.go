// Moa Adventure para PC (Windows): abre o jogo numa janela com o WebView2 do próprio Windows.
//
// Segurança:
//   - o jogo (HTML único, embutido no .exe) é servido só em 127.0.0.1, só leitura, só o caminho "/";
//   - o cabeçalho Host é conferido (bloqueia ataques de DNS rebinding);
//   - a página não tem acesso a arquivos nem a comandos do sistema (nenhuma ponte nativa é exposta);
//   - a CSP do próprio HTML continua valendo (sem rede externa).
//
// O save fica no localStorage do WebView2, em %LOCALAPPDATA%\MoaAdventure (porta fixa = mesma origem
// a cada abertura, então o progresso não se perde).
package main

import (
	_ "embed"
	"errors"
	"net"
	"net/http"
	"strconv"
	"time"
)

//go:embed game/index.html
var page []byte

// portas fixas (a primeira livre é usada); trocar de porta muda a origem e o save
var ports = []int{47823, 47824, 47825}

// handler só entrega o jogo: GET/HEAD em "/", com o Host exato (sem DNS rebinding)
func handler(addr string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr || r.URL.Path != "/" || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
			http.NotFound(w, r)
			return
		}
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cache-Control", "no-store")
		h.Set("Referrer-Policy", "no-referrer")
		w.Write(page)
	})
}

func serve() (string, error) {
	for _, p := range ports {
		addr := "127.0.0.1:" + strconv.Itoa(p)
		ln, err := net.Listen("tcp", addr)
		if err != nil {
			continue
		}
		srv := &http.Server{Handler: handler(addr), ReadHeaderTimeout: 5 * time.Second}
		go srv.Serve(ln)
		return "http://" + addr + "/", nil
	}
	return "", errors.New("nenhuma porta livre")
}
