#!/usr/bin/env bash
# Copia este repo a ~/.config (sistema nuevo). Antes guarda una copia de lo que vaya a pisar.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
conf="$HOME/.config"
backup="$conf/.dotfiles-backup-$(date +%Y%m%d-%H%M%S)"

backup_path() { # $1 = ruta relativa a ~/.config
  if [ -e "$conf/$1" ]; then
    mkdir -p "$backup/$(dirname "$1")"
    cp -R "$conf/$1" "$backup/$1"
  fi
}

# nvim y ghostty: se copian enteros
for tool in nvim ghostty; do
  backup_path "$tool"
  mkdir -p "$conf/$tool"
  cp -R "$here/$tool/." "$conf/$tool/"
done

# tuios: scripts del dock en ~/.config, config.toml en Application Support (junto a sus sesiones, que no se tocan)
backup_path tuios
mkdir -p "$conf/tuios"
cp -R "$here/tuios/dock" "$conf/tuios/"
tuios_dir="$HOME/Library/Application Support/tuios"
if [ -e "$tuios_dir/config.toml" ]; then
  mkdir -p "$backup/tuios"
  cp "$tuios_dir/config.toml" "$backup/tuios/config.toml"
fi
mkdir -p "$tuios_dir"
cp "$here/tuios/config.toml" "$tuios_dir/config.toml"

# herdr-app mezcla config con estado de la app: solo se pisa lo que trae el repo
for item in rice.json keys.json shared.json layouts themes backgrounds; do
  backup_path "herdr-app/$item"
done
mkdir -p "$conf/herdr-app"
cp -R "$here/herdr-app/." "$conf/herdr-app/"

echo "Listo. Abre nvim para que instale los plugins y reinicia herdr-app."
[ -d "$backup" ] && echo "Copia de lo anterior en: $backup"
