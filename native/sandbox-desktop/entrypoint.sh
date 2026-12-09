#!/usr/bin/env bash
set -euo pipefail

DISPLAY_NUM="${DISPLAY:-:99}"
RESOLUTION="${SCREEN_RESOLUTION:-1440x900x24}"

Xvfb "$DISPLAY_NUM" -screen 0 "$RESOLUTION" -ac +extension GLX +render -noreset &
XVFB_PID=$!

for _ in $(seq 1 20); do
  if [ -S "/tmp/.X11-unix/X${DISPLAY_NUM#:}" ]; then
    break
  fi
  sleep 0.2
done

export DISPLAY="$DISPLAY_NUM"
fluxbox &
x11vnc -display "$DISPLAY_NUM" -forever -shared -nopw -rfbport 5900 -bg -o /tmp/x11vnc.log
websockify --web=/usr/share/novnc/ 6080 127.0.0.1:5900 &

wait "$XVFB_PID"
