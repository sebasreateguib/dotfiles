#!/usr/bin/env python3
"""Copia tu config viva a este repo (la original no se mueve ni se borra).

Uso: ./sync.py   y luego git add / commit / push.
"""
import json, os, shutil, sys

HOME = os.path.expanduser("~")
CONF = os.path.join(HOME, ".config")
HERE = os.path.dirname(os.path.abspath(__file__))
SKIP_NAMES = {".DS_Store", "gpui-kit.d.ts"}
LAYOUT = "na29-islands"
# Themes de na29-islands (los demas de ~/.config/herdr-app/themes son de Omarchy o vienen con la app).
# Si agregas uno nuevo, ponlo aqui.
THEMES = (
    "catppuccin-frappe", "catppuccin-macchiato", "catppuccin-mocha", "dracula", "everforest-dark",
    "github-dark", "gruvbox-dark", "kanagawa", "nord", "rose-pine", "rose-pine-moon", "solarized-dark",
    "tokyo-night", "tokyo-night-storm",
)


def skip(name):
    return name in SKIP_NAMES or ".bak" in name or ".antes-" in name or name.startswith("keys.json.before")


def copy_file(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy2(src, dst)


def fresh(path):
    shutil.rmtree(path, ignore_errors=True)
    os.makedirs(path, exist_ok=True)


def copy_tree(src, dst, drop_dirs=(), drop_files=()):
    for root, dirs, files in os.walk(src):
        dirs[:] = [d for d in dirs if d not in drop_dirs and not d.startswith(".")]
        for f in files:
            if skip(f) or f in drop_files:
                continue
            rel = os.path.relpath(os.path.join(root, f), src)
            copy_file(os.path.join(root, f), os.path.join(dst, rel))


def sync_nvim():
    dst = os.path.join(HERE, "nvim")
    fresh(dst)
    # .git propio no se copia; el resto de dotfiles (.gitignore, .neoconf.json) si
    for root, dirs, files in os.walk(os.path.join(CONF, "nvim")):
        dirs[:] = [d for d in dirs if d != ".git"]
        for f in files:
            if f == ".DS_Store":
                continue
            rel = os.path.relpath(os.path.join(root, f), os.path.join(CONF, "nvim"))
            copy_file(os.path.join(root, f), os.path.join(dst, rel))


def sync_ghostty():
    dst = os.path.join(HERE, "ghostty")
    fresh(dst)
    copy_file(os.path.join(CONF, "ghostty", "config"), os.path.join(dst, "config"))
    # `shaders/` es un clon de otro repo: no se copia (ver README)
    copy_tree(os.path.join(CONF, "ghostty", "shaders-custom"), os.path.join(dst, "shaders-custom"))


def sync_tuios():
    # config.toml vive en Application Support; los scripts del dock, en ~/.config/tuios
    dst = os.path.join(HERE, "tuios")
    fresh(dst)
    with open(os.path.join(HOME, "Library", "Application Support", "tuios", "config.toml")) as fh:
        text = fh.read()
    with open(os.path.join(dst, "config.toml"), "w") as fh:
        fh.write(text.replace(HOME, "~"))
    copy_tree(os.path.join(CONF, "tuios", "dock"), os.path.join(dst, "dock"))


def sync_herdr_app():
    """Solo el layout na29-islands: sus mods, sus themes, su wallpaper y lo minimo para que funcione."""
    src, dst = os.path.join(CONF, "herdr-app"), os.path.join(HERE, "herdr-app")
    fresh(dst)
    bundled = json.load(open(os.path.join(src, "installed.json")))
    # mods: ni los que ya trae la app, ni los del layout Omarchy. Sin binarios (bin/) ni rutas de la maquina.
    for m in sorted(os.listdir(os.path.join(src, "mods"))):
        if m in bundled or m.startswith((".", "omarchy-")):
            continue
        drop = ("config.json",) if m == "gitview" else ()
        copy_tree(os.path.join(src, "mods", m), os.path.join(dst, "mods", m), drop_dirs=("bin",), drop_files=drop)
    copy_file(os.path.join(src, "layouts", LAYOUT + ".json"), os.path.join(dst, "layouts", LAYOUT + ".json"))
    for t in THEMES:
        copy_file(os.path.join(src, "themes", t + ".json"), os.path.join(dst, "themes", t + ".json"))
    # rice.json: wallpaper y aspecto que leen los mods
    copy_file(os.path.join(src, "rice.json"), os.path.join(dst, "rice.json"))
    # keys.json: sin los atajos propios de otros layouts
    keys = json.load(open(os.path.join(src, "keys.json")))
    keys = {k: v for k, v in keys.items() if not k.startswith("layout:") or k == "layout:" + LAYOUT}
    with open(os.path.join(dst, "keys.json"), "w") as fh:
        json.dump(keys, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    # shared.json: solo el layout y su aspecto, sin ids ni rutas de tus workspaces
    shared = json.load(open(os.path.join(src, "shared.json")))
    keep = ("layout", "workspace.panels", "sidebar.width", "sidebar.collapsed", "rice")
    shared = {k: shared[k] for k in keep if k in shared}
    shared["layout"] = LAYOUT
    with open(os.path.join(dst, "shared.json"), "w") as fh:
        json.dump(shared, fh, indent=2)
    # wallpaper: el que usa el layout y el que tenga puesto rice.json (normalmente el mismo)
    layout_bg = json.load(open(os.path.join(src, "layouts", LAYOUT + ".json"))).get("background")
    layout_bg = layout_bg.get("image") if isinstance(layout_bg, dict) else None
    rice_bg = json.load(open(os.path.join(src, "rice.json"))).get("background.image")
    for bg in {layout_bg, rice_bg} - {None}:
        if os.path.isfile(os.path.join(src, bg)):
            copy_file(os.path.join(src, bg), os.path.join(dst, bg))


if __name__ == "__main__":
    for step in (sync_nvim, sync_ghostty, sync_tuios, sync_herdr_app):
        step()
        print("ok", step.__name__)
