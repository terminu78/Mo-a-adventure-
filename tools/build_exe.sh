#!/usr/bin/env bash
# Gera desktop/dist/MoaAdventure.exe (Windows 10/11, x64) a partir de game/dist/moa.html.
# Requer Go 1.22+. Funciona em Linux/macOS/Windows (compilação cruzada, sem CGO).
set -euo pipefail
cd "$(dirname "$0")/.."
python3 tools/build_game.py
mkdir -p desktop/game desktop/dist
cp game/dist/moa.html desktop/game/index.html
cd desktop
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64   # ícone + manifesto + versão
go test ./...                                                 # testes do servidor local
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-H windowsgui -s -w" -o dist/MoaAdventure.exe .
echo "ok desktop/dist/MoaAdventure.exe ($(du -h dist/MoaAdventure.exe | cut -f1))"
