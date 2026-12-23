package main

import (
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

func TestServe(t *testing.T) {
	url, err := serve()
	if err != nil {
		t.Fatal(err)
	}
	host := strings.TrimSuffix(strings.TrimPrefix(url, "http://"), "/")
	get := func(method, path, h string) int {
		req, _ := http.NewRequest(method, "http://"+host+path, nil)
		if h != "" {
			req.Host = h
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		io.Copy(io.Discard, res.Body)
		res.Body.Close()
		return res.StatusCode
	}
	if c := get("GET", "/", ""); c != 200 {
		t.Fatal("jogo não abriu", c)
	}
	for _, c := range []struct{ m, p, h string }{{"GET", "/../etc/passwd", ""}, {"GET", "/x", ""}, {"POST", "/", ""}, {"GET", "/", "evil.com"}} {
		if code := get(c.m, c.p, c.h); code != 404 {
			t.Fatalf("%v deveria dar 404, deu %d", c, code)
		}
	}
}

// MOA_SERVE=1 go test -run TestHold: deixa o servidor no ar para testar no navegador
func TestHold(t *testing.T) {
	if os.Getenv("MOA_SERVE") == "" {
		t.Skip()
	}
	url, _ := serve()
	t.Log(url)
	time.Sleep(40 * time.Second)
}
