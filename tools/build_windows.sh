#!/usr/bin/env bash
# Gera game/dist/windows/MoaAdventure-win64.zip (pasta portátil com MoaAdventure.exe).
# Uso: tools/build_windows.sh <electron-vX-win32-x64.zip já conferido pelo SHASUMS256.txt>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; EZIP="$1"
OUT="$ROOT/game/dist/windows"; APP="$OUT/MoaAdventure"
python3 "$ROOT/tools/build_game.py" >/dev/null
rm -rf "$APP" "$OUT/MoaAdventure-win64.zip"; mkdir -p "$APP"
unzip -q "$EZIP" -d "$APP"
mv "$APP/electron.exe" "$APP/MoaAdventure.exe"
rm -f "$APP/resources/default_app.asar"
find "$APP/locales" -name '*.pak' ! -name 'pt-BR.pak' ! -name 'en-US.pak' -delete
mkdir -p "$APP/resources/app"
cp "$ROOT/tools/desktop/main.js" "$ROOT/tools/desktop/package.json" "$APP/resources/app/"
cp "$ROOT/game/dist/moa.html" "$APP/resources/app/moa.html"
printf 'Moa Adventure (18+)\r\n\r\nExtraia a pasta e abra MoaAdventure.exe.\r\nF11 ou o botão no topo: tela cheia.\r\nO progresso fica salvo no seu usuário do Windows (AppData\\Roaming\\Moa Adventure).\r\n' > "$APP/LEIA-ME.txt"
(cd "$OUT" && zip -qr -9 MoaAdventure-win64.zip MoaAdventure)
ls -la "$OUT/MoaAdventure-win64.zip"
