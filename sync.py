#!/usr/bin/env python3
"""Copia tu config viva de ~/.config a este repo (nada se mueve ni se borra en ~/.config).

Uso: ./sync.py   y luego git add / commit / push.
"""
import json, os, shutil, sys

HOME = os.path.expanduser("~")
CONF = os.path.join(HOME, ".config")
HERE = os.path.dirname(os.path.abspath(__file__))
SKIP_NAMES = {".DS_Store", "gpui-kit.d.ts"}


def skip(name):
    return name in SKIP_NAMES or ".bak" in name or name.startswith("keys.json.before")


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


def sync_herdr():
    dst = os.path.join(HERE, "herdr")
    fresh(dst)
    copy_file(os.path.join(CONF, "herdr", "config.toml"), os.path.join(dst, "config.toml"))


def sync_herdr_app():
    src, dst = os.path.join(CONF, "herdr-app"), os.path.join(HERE, "herdr-app")
    fresh(dst)
    bundled = json.load(open(os.path.join(src, "installed.json")))
    # mods propios: los que no trae la app. Sin binarios (bin/) ni rutas de la maquina.
    for m in sorted(os.listdir(os.path.join(src, "mods"))):
        if m in bundled or m.startswith("."):
            continue
        drop = ("config.json",) if m == "gitview" else ()
        copy_tree(os.path.join(src, "mods", m), os.path.join(dst, "mods", m), drop_dirs=("bin",), drop_files=drop)
    for d in ("layouts", "themes"):
        for f in sorted(os.listdir(os.path.join(src, d))):
            p = os.path.join(src, d, f)
            if os.path.isfile(p) and not skip(f) and not f.startswith("."):
                copy_file(p, os.path.join(dst, d, f))
    for f in ("rice.json", "settings.json", "keys.json"):
        copy_file(os.path.join(src, f), os.path.join(dst, f))
    # shared.json: solo el layout y su aspecto, sin ids ni rutas de tus workspaces
    shared = json.load(open(os.path.join(src, "shared.json")))
    keep = ("layout", "workspace.panels", "sidebar.width", "sidebar.collapsed", "rice")
    with open(os.path.join(dst, "shared.json"), "w") as fh:
        json.dump({k: shared[k] for k in keep if k in shared}, fh, indent=2)
    # fondo que usa rice.json
    bg = json.load(open(os.path.join(src, "rice.json"))).get("background.image")
    if bg and os.path.isfile(os.path.join(src, bg)):
        copy_file(os.path.join(src, bg), os.path.join(dst, bg))


if __name__ == "__main__":
    for step in (sync_nvim, sync_ghostty, sync_herdr, sync_herdr_app):
        step()
        print("ok", step.__name__)
