#!/bin/sh
# Dock: uso de CPU de todo el Mac, "◐ 12%". Ámbar desde 70%, rojo desde 90%.
n=$(sysctl -n hw.ncpu)
pct=$(ps -A -o %cpu= | awk -v n="$n" '{s+=$1} END {v=s/n; if (v>100) v=100; printf "%d", v}')
color='\033[38;2;110;112;125m'; txt='\033[0m'
if [ "$pct" -ge 90 ]; then color='\033[38;2;224;108;117m'; txt=$color
elif [ "$pct" -ge 70 ]; then color='\033[38;2;217;164;65m'; txt=$color
fi
printf "${color}◐\033[0m ${txt}%s%%\033[0m\n" "$pct"
