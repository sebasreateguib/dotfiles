# dotfiles

**Neovim** (LazyVim), **Ghostty** y **herdr-app** (layout `na29-islands`).

```
nvim/        -> ~/.config/nvim
ghostty/     -> ~/.config/ghostty
herdr/       -> ~/.config/herdr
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
- **herdr-app/mods/gitview/bin/herdr-gitview**: binario del mod `gitview`. Sin él, el botón Git no
  funciona hasta que lo reinstales. Tampoco `gitview/config.json` (rutas de la máquina).
- Los `gpui-kit.d.ts` (tipos para el editor), estado de sesión, logs, sockets y telemetría.
- Los mods de herdr-app que trae la app; solo van los mods propios o instalados aparte.
