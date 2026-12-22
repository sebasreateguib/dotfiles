#!/bin/sh
# Dock: memoria usada (activa + wired + comprimida), "≡ 6.2G". Ámbar desde 75% de la RAM, rojo desde 90%.
total=$(sysctl -n hw.memsize)
vm_stat | awk -v total="$total" '
	/page size of/            { ps = $8 }
	/^Pages active/           { a = $3 }
	/^Pages wired down/       { w = $4 }
	/occupied by compressor/  { c = $5 }
	END {
		used = (a + w + c) * ps
		pct = used / total * 100
		color = "\033[38;2;110;112;125m"; txt = "\033[0m"
		if (pct >= 90)      { color = "\033[38;2;224;108;117m"; txt = color }
		else if (pct >= 75) { color = "\033[38;2;217;164;65m";  txt = color }
		printf "%s≡\033[0m %s%.1fG\033[0m\n", color, txt, used / 1073741824
	}'
