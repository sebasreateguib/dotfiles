<p align="center">
  <img src="assets/nvim.webp" alt="nvim startup" width="100%">
</p>

<h3 align="center">~/dotfiles</h3>

<table align="center">
  <tr>
    <td><a href="nvim"><b>nvim</b></a></td>
    <td>LazyVim, intro hexrain y dashboard con calendario de GitHub</td>
  </tr>
  <tr>
    <td><a href="ghostty"><b>ghostty</b></a></td>
    <td>Config y shaders de cursor propios</td>
  </tr>
  <tr>
    <td><a href="tuios"><b>tuios</b></a></td>
    <td>Atajos, apariencia y widgets del dock</td>
  </tr>
  <tr>
    <td><a href="herdr-app"><b>herdr&#8209;app</b></a></td>
    <td>Layout <code>na29-islands</code> con sus mods, themes y wallpaper</td>
  </tr>
</table>

### Instalar

```sh
git clone git@github.com:sebasreateguib/dotfiles.git && cd dotfiles
./install.sh
```

Copia todo a `~/.config` (el `config.toml` de tuios va en `~/Library/Application Support/tuios`).
Lo que ya tengas se guarda antes en `~/.config/.dotfiles-backup-<fecha>`.

<details>
<summary><b>Recordatorio</b>: lo que no viene en el repo</summary>
<br>

- **ghostty/shaders/** es un clon de otro repo. Si quieres los shaders alternativos:
  `git clone https://github.com/sahaj-b/ghostty-cursor-shaders ~/.config/ghostty/shaders`
- **tuios**: el widget de git del dock necesita `jq`.
- **herdr-app/mods/gitview/bin/herdr-gitview**: binario del mod `gitview`. Sin él, el botón Git no
  funciona hasta que lo reinstales. Tampoco `gitview/config.json` (rutas de la máquina).
- Los `gpui-kit.d.ts` (tipos para el editor), estado de sesión, logs, sockets y telemetría.
- De herdr-app solo va lo de `na29-islands`: su layout, mods, themes y wallpaper, más `rice.json`, `keys.json` y
  `shared.json`, que hacen falta para que funcione. Fuera quedan el layout Omarchy y lo que ya trae la app.

</details>
