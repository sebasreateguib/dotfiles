#!/bin/sh
# Dock: rama de git del panel enfocado, "⎇ main" (con "*" si hay cambios sin commitear).
# No imprime nada si el panel no está en un repositorio.
cwd=$(tuios list-windows --json 2>/dev/null | jq -r '.focused_window_id as $f | .windows[] | select(.window_id == $f) | .cwd' 2>/dev/null)
[ -n "$cwd" ] && [ -d "$cwd" ] || exit 0
branch=$(git -C "$cwd" branch --show-current 2>/dev/null)
[ -n "$branch" ] || branch=$(git -C "$cwd" rev-parse --short HEAD 2>/dev/null)
[ -n "$branch" ] || exit 0
dirty=''
[ -n "$(git -C "$cwd" status --porcelain 2>/dev/null | head -n 1)" ] && dirty='\033[38;2;224;108;117m*\033[0m'
printf "\033[38;2;110;112;125m⎇\033[0m %s${dirty}\n" "$branch"
