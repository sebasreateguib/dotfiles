#!/bin/sh
# Dock: batería, "▮ 87%". Verde; ámbar bajo 40% y rojo bajo 20% si no está cargando.
line=$(pmset -g batt | sed -n '2p')
pct=$(printf '%s' "$line" | sed -n 's/.*[^0-9]\([0-9][0-9]*\)%.*/\1/p')
[ -n "$pct" ] || exit 0
color='\033[38;2;143;191;106m'
case "$line" in
*discharging*)
	if [ "$pct" -le 20 ]; then color='\033[38;2;224;108;117m'
	elif [ "$pct" -le 40 ]; then color='\033[38;2;217;164;65m'
	fi ;;
esac
printf "${color}▮\033[0m %s%%\n" "$pct"
