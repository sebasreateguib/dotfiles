#!/bin/sh
# Dock: volumen de salida, "♪ 45%". Atenuado y "mute" si está silenciado.
out=$(osascript -e 'set v to get volume settings' -e 'return (output volume of v as string) & "," & (output muted of v as string)' 2>/dev/null)
vol=${out%%,*}
muted=${out##*,}
case "$vol" in ''|*[!0-9]*) exit 0 ;; esac
if [ "$muted" = "true" ] || [ "$vol" -eq 0 ]; then
  printf '\033[38;2;110;112;125m♪ mute\033[0m\n'
else
  printf '\033[38;2;110;112;125m♪\033[0m %s%%\n' "$vol"
fi
