#!/bin/bash
# Double-click to open Thoughts on AI from this folder. Everything runs on this computer.
cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://127.0.0.1:$PORT/"
echo "Thoughts on AI: local copy"
echo "Keep this window open while you use it. Close it to stop."
if command -v uv >/dev/null 2>&1; then PY="uv run --no-project python"
elif [ -x "$HOME/.local/bin/uv" ]; then PY="$HOME/.local/bin/uv run --no-project python"
else PY="python3"; fi
$PY tools/stamp.py || true
if curl -s -o /dev/null --max-time 2 "$URL"; then open "$URL"; exit 0; fi
( sleep 1.5; open "$URL" ) &
# A small local server that asks the browser to check each file for changes, so an edited site is never shown half old.
$PY - "$PORT" <<'PYEOF'
import http.server, sys
class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *args):
        pass
print("Serving at http://127.0.0.1:%s/" % sys.argv[1], flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
PYEOF
echo
read -n 1 -s -r -p "The local copy has stopped. Press any key to close this window."
