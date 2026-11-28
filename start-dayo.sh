#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

DAYO_DIR="${DAYO_DIR:-$HOME/dayo-humanized}"
PORT="${PORT:-3005}"
LOG_FILE="${TMPDIR:-/tmp}/dayo-${PORT}.log"

if [ ! -d "$DAYO_DIR" ]; then
  echo "[setup-dayo] Cloning Dayo into $DAYO_DIR..."
  git clone https://github.com/picothelemonaza/dayo-literary-vn.git "$DAYO_DIR"
fi

cd "$DAYO_DIR"

if [ ! -d node_modules ]; then
  echo "[setup-dayo] Installing dependencies..."
  npm install
fi

if [ ! -d dist ]; then
  echo "[setup-dayo] Building frontend..."
  npm run build
fi

# Kill only existing Dayo server processes (preserve FaithMagnes on :3000)
for pid in $(pgrep -f "server\.ts" 2>/dev/null || true); do
  if [ "$pid" != "$$" ] && [ "$(readlink /proc/$pid/cwd 2>/dev/null || true)" = "$DAYO_DIR" ]; then
    kill -9 "$pid" 2>/dev/null || true
  fi
done

sleep 1
nohup env PORT="$PORT" npx tsx server.ts > "$LOG_FILE" 2>&1 < /dev/null &
sleep 3

CODE=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:${PORT}/" || echo "000")
echo "DAYO_${PORT}=${CODE}"

if [ "$CODE" = "200" ] && command -v am >/dev/null 2>&1; then
  am start -a android.intent.action.VIEW -d "http://localhost:${PORT}" >/dev/null 2>&1 || true
fi
