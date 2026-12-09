"""Package public StalkerWeb assets. No dependencies; run from any directory."""
import json
from pathlib import Path, PurePosixPath
import re
import shutil
from build_offline import build_offline

WEB = Path(__file__).resolve().parent
OUT = WEB.parent / "dist"
OUT.mkdir(exist_ok=True)
build_offline()
for name in ("index.html", "styles.css", "bootstrap.js", "offline-app.js", "loot.js", "loot-fallback.js",
             "gm-access.js", "item-viewer.js", "encyclopedia.js", "barkeep.js", "app.js", "pda-audio.js", "pda-feedback.js", "pda-radio.js",
             "pda-about.js", "engine.js", "sample-data.js", "roster.js"):
    shutil.copyfile(WEB / name, OUT / name)
for sound in ("assets/sounds/detectors/echo.ogg", "assets/sounds/detectors/da-2-beep.ogg",
              "assets/sounds/ui/menu-click.ogg", "assets/sounds/ui/menu-scroll.ogg"):
    source = Path(sound)
    (OUT / source).parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(WEB / source, OUT / source)
echo_sound = Path("assets/sounds/detectors/echo.ogg")
(OUT / echo_sound.with_name("echo_holster.ogg")).unlink(missing_ok=True)
(OUT / "data").mkdir(exist_ok=True)
files = []
# Remove obsolete feed data from an earlier package.
(OUT / "data" / "pda_chatter.json").unlink(missing_ok=True)
# Explicit allowlist: never publish SQLite files, bot state, or arbitrary data/ files.
for name in ("loot_tables.json", "items.json", "npc_names.json", "item_icons.json", "artifacts.json", "radio_stations.json",
             "encyclopedia.json", "stalker_jobs.json", "stalker_portraits.json"):
    source = WEB / "data" / name
    destination = OUT / "data" / name
    if source.exists():
        json.loads(source.read_text(encoding="utf-8"))
        shutil.copyfile(source, destination)
        files.append(name)
    elif destination.exists():
        destination.unlink()
tables = json.loads((WEB / "data/loot_tables.json").read_text(encoding="utf-8"))
item_paths = {item["icon"] for pool in ("items", "viewer_items")
              for group in tables.get(pool, {}).values() for item in group if item.get("icon")}
if "item_icons.json" in files:
    icons = json.loads((WEB / "data/item_icons.json").read_text(encoding="utf-8"))
    item_paths.update(icons.values())
for value in sorted(item_paths):
    path = PurePosixPath(value)
    match = re.fullmatch(r"(assets/(?:items|icons/(?:devices|weapons|junk|ammo|armor|stalker2)))/(?:[\w .-]+/)*[\w .-]+\.(png|webp)", value, re.I)
    if not match or ".." in path.parts or path.as_posix() != value:
        raise ValueError(f"Invalid item icon path: {value!r}")
    asset_directory = WEB / match.group(1).lower()
    source = (WEB / path).resolve()
    if not source.is_relative_to(asset_directory):
        raise ValueError(f"Item icon is outside {asset_directory.relative_to(WEB)}: {value!r}")
    destination = OUT / path
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)
# Copy the artwork indexed by the artifact guide.
artifacts = json.loads((WEB / "data/artifacts.json").read_text(encoding="utf-8"))
for entry in artifacts:
    paths = [entry["icon"]] if entry.get("icon") else []
    paths.extend(entry.get("alternate_icons", []))
    for value in paths:
        if not re.fullmatch(r"assets/icons/artifacts/[a-z0-9-]+\.(png|jpe?g|webp)", value):
            raise ValueError(f"Invalid artifact icon path: {value!r}")
        source = (WEB / value).resolve()
        if not source.is_relative_to(WEB / "assets/icons/artifacts"):
            raise ValueError(f"Artifact icon is outside assets/icons/artifacts: {value!r}")
        destination = OUT / value
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
# Copy only indexed portraits into the packaged site.
portraits = json.loads((WEB / "data/stalker_portraits.json").read_text(encoding="utf-8"))
for kit in (kit for kits in portraits.values() for kit in kits):
    value = kit["image"]
    if not re.fullmatch(r"assets/portraits/3d/[a-z0-9_-]+\.png", value):
        raise ValueError(f"Invalid roster portrait path: {value!r}")
    path = PurePosixPath(value)
    source = (WEB / path).resolve()
    if not source.is_relative_to(WEB / "assets/portraits/3d"):
        raise ValueError(f"Roster portrait is outside assets/portraits/3d: {value!r}")
    if source.is_file():
        destination = OUT / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
# Copy referenced encyclopedia images into the packaged site.
for entry in json.loads((WEB / "data/encyclopedia.json").read_text(encoding="utf-8"))["entries"]:
    value = entry.get("image")
    if not value:
        continue
    path = PurePosixPath(value)
    image_match = re.fullmatch(
        r"(assets/encyclopedia)/(?:[\w .-]+/)*[\w .-]+\.(?:png|webp|jpg|jpeg|svg|gif)|(assets/patches)/[\w.-]+\.webp",
        value, re.I,
    )
    if not image_match or ".." in path.parts:
        raise ValueError(f"Invalid encyclopedia image path: {value!r}")
    asset_directory = WEB / (image_match.group(1) or image_match.group(2)).lower()
    source = (WEB / path).resolve()
    if not source.is_relative_to(asset_directory):
        raise ValueError(f"Encyclopedia image is outside {asset_directory.relative_to(WEB)}: {value!r}")
    if source.is_file():
        destination = OUT / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
(OUT / "data-manifest.json").write_text(json.dumps({"mode": "bundled", "files": files}), encoding="utf-8")
print(f"StalkerWeb ready: {OUT} ({len(files)} public data files)")
