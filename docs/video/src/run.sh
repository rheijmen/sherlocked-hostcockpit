#!/usr/bin/env bash
# Records the introduction video. Needs: node 22, Playwright (Chromium) and ffmpeg.
#   OUT       where the video and the subtitles go (not in git)
#   FONT_DIR  optional: a folder with the Freight Big Pro .otf files (licensed, not in git), see README
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; OUT="${OUT:-$here/out}"; PORT="${PORT:-3222}"; mkdir -p "$OUT"
# The recording server renders the real pages from made-up data. Start it WITHOUT any Quinbook, L1nda, Voys,
# Telegram, Edge Config, store or mail variables in the environment: it does not use them.
env -i PATH="$PATH" HOME="$HOME" PORT="$PORT" FONT_DIR="${FONT_DIR:-}" COCKPIT_SHA="$(git -C "$here" rev-parse --short origin/stream/mvp 2>/dev/null || true)" node "$here/server.mjs" &
srv=$!; trap 'kill $srv 2>/dev/null || true' EXIT; sleep 1
APP_URL="http://localhost:$PORT" OUT="$OUT" node "$here/record.cjs"
echo "video: $OUT/final.mp4 (with voice) or $OUT/raw.mp4 (picture only)   subtitles: $OUT/subtitles.srt"
