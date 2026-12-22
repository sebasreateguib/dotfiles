# dotfiles

![nvim startup](assets/nvim.webp)

**Neovim** (LazyVim), **Ghostty**, **tuios** y **herdr-app** (layout `na29-islands`).

```
nvim/        -> ~/.config/nvim
ghostty/     -> ~/.config/ghostty
tuios/       -> ~/.config/tuios (dock) y ~/Library/Application Support/tuios (config.toml)
herdr-app/   -> ~/.config/herdr-app
```

## Sistema nuevo

```sh
git clone git@github.com:sebasreateguib/dotfiles.git && cd dotfiles
./install.sh
```
## Recordatorio

- **ghostty/shaders/** es un clon de otro repo. Si quieres los shaders alternativos:
  `git clone https://github.com/sahaj-b/ghostty-cursor-shaders ~/.config/ghostty/shaders`
- **tuios**: el widget de git del dock necesita `jq`.
- **herdr-app/mods/gitview/bin/herdr-gitview**: binario del mod `gitview`. Sin él, el botón Git no
  funciona hasta que lo reinstales. Tampoco `gitview/config.json` (rutas de la máquina).
- Los `gpui-kit.d.ts` (tipos para el editor), estado de sesión, logs, sockets y telemetría.
- De herdr-app solo va lo de `na29-islands`: su layout, mods, themes y wallpaper, más `rice.json`, `keys.json` y
  `shared.json`, que hacen falta para que funcione. Fuera quedan el layout Omarchy y lo que ya trae la app.
