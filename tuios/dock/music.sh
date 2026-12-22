#!/bin/sh
# Dock: canción actual de Apple Music, estilo "♬ Canción · Artista ━━━━──────".
# No imprime nada (el módulo se oculta) si Music está cerrado o detenido.
info=$(osascript 2>/dev/null <<'EOF'
if application "Music" is not running then return ""
tell application "Music"
	set s to player state
	if s is stopped then return ""
	try
		set n to name of current track
		set a to artist of current track
		set d to duration of current track
		set p to player position
	on error
		return ""
	end try
	if (count of n) > 28 then set n to (text 1 thru 27 of n) & "…"
	if (count of a) > 22 then set a to (text 1 thru 21 of a) & "…"
	set f to 0
	if d > 0 then set f to round (p / d * 10) rounding down
	if f > 10 then set f to 10
	if s is playing then
		set estado to "play"
	else
		set estado to "pause"
	end if
	return estado & tab & n & tab & a & tab & f
end tell
EOF
)
[ -n "$info" ] || exit 0

IFS='	' read -r state name artist filled <<EOF
$info
EOF

dim='\033[38;2;110;112;125m'
gold='\033[38;2;217;164;65m'
off='\033[0m'

icon='♬'; [ "$state" = pause ] && icon='⏸'
bar_on=$(printf '%*s' "$filled" '' | sed 's/ /━/g')
bar_off=$(printf '%*s' $((10 - filled)) '' | sed 's/ /─/g')

printf "%s %s ${dim}· %s${off} ${gold}%s${dim}%s${off}\n" \
	"$icon" "$name" "$artist" "$bar_on" "$bar_off"
