#!/bin/sh
# Dock: botones de música. Uso: music-btn.sh prev|next. Solo se dibuja si Music está abierto.
pgrep -x Music >/dev/null 2>&1 || exit 0
case "$1" in
prev) printf '\033[38;2;110;112;125m⏮\033[0m\n' ;;
next) printf '\033[38;2;110;112;125m⏭\033[0m\n' ;;
esac
