"""Extract selected atlas cells; keep any valid catalog icon already in use."""
import json
from pathlib import Path
import struct
from PIL import Image
from extract_item_icons import read_ltx, grid_box

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'docs'
PACKS = ROOT / 'STALKER RP FILES'
CREPIS = PACKS / 'CREPIS_ICONS/mods/1_icons_features/1_vanilla_models/gamedata/textures/ui/ui_icon_equipment.dds'
DEAD = PACKS / "DeadEnvoy's Icons (Backpacks)/gamedata"
# Exact English item names in base st_items_tools/cooking/backpacks identify these
# catalog IDs with the following base item sections and inventory coordinates.
CREPIS_CELLS = {
    'itm_gunsmith_tools': ('itm_ammokit', (6, 54, 2, 1)),
    'itm_firestarter': ('matches', (7, 32, 1, 1)),
    'itm_quick_release': ('itm_actor_backpack', (14, 48, 1, 1)),
}


def atlas_crop(path, box):
    """Read an uncompressed 32-bit RGBA DDS region without decoding a huge atlas."""
    with path.open('rb') as source:
        header = source.read(128)
        if len(header) != 128 or header[:4] != b'DDS ':
            raise ValueError(f'Invalid DDS header: {path}')
        height, width = struct.unpack_from('<II', header, 12)
        fourcc = header[84:88]
        bits, r, g, b, a = struct.unpack_from('<IIIII', header, 88)
        if fourcc != b'\0\0\0\0' or (bits, r, g, b, a) != (32, 255, 65280, 16711680, 4278190080):
            raise ValueError(f'Unsupported DDS pixel format: {path}')
        left, top, right, bottom = box
        if not (0 <= left < right <= width and 0 <= top < bottom <= height):
            raise ValueError(f'Invalid grid region {box} in {path}')
        rows = []
        for y in range(top, bottom):
            source.seek(128 + (y * width + left) * 4)
            rows.append(source.read((right - left) * 4))
        image = Image.frombytes('RGBA', (right - left, bottom - top), b''.join(rows))
        bounds = image.getchannel('A').getbbox()
        if not bounds:
            raise ValueError(f'Empty icon region {box} in {path}')
        return image.crop(bounds)


def main():
    tables_path = WEB / 'data/loot_tables.json'
    tables = json.loads(tables_path.read_text(encoding='utf8'))
    icons = json.loads((WEB / 'data/item_icons.json').read_text(encoding='utf8'))
    records = {item['id']: item for pool in ('items', 'viewer_items')
               for entries in tables[pool].values() for item in entries}
    index = {'crepis': {}, 'deadenvoy_backpacks': {}}
    for ident, (section, grid) in CREPIS_CELLS.items():
        item = records[ident]
        old = item.get('icon') or icons.get(ident)
        target = f'assets/items/generated/crepis-tool-{section}.png'
        if old and (WEB / old).is_file():
            if old == target:
                index['crepis'][ident] = {'section': section, 'grid': list(grid), 'icon': target}
            continue
        x, y, width, height = grid
        (WEB / target).parent.mkdir(parents=True, exist_ok=True)
        atlas_crop(CREPIS, (x*50, y*50, (x+width)*50, (y+height)*50)).save(WEB / target, optimize=True)
        item['icon'] = target
        index['crepis'][ident] = {'section': section, 'grid': list(grid), 'icon': target}
    definitions = read_ltx(DEAD / 'configs/icon_override/ico_backpacks.ltx')
    for ident, (_, values) in definitions.items():
        if ident not in records:
            continue
        box = grid_box(values)
        target = f'assets/items/generated/deadenvoy-{ident}.png'
        (WEB / target).parent.mkdir(parents=True, exist_ok=True)
        atlas_crop(DEAD / 'textures/ui/ui_backpacks.dds', box).save(WEB / target, optimize=True)
        item = records[ident]
        old = item.get('icon') or icons.get(ident)
        preserved = bool(old and (WEB / old).is_file())
        if not preserved:
            item['icon'] = target
        index['deadenvoy_backpacks'][ident] = {
            'grid': [int(values[k]) for k in ('inv_grid_x','inv_grid_y','inv_grid_width','inv_grid_height')],
            'alternate_icon': target, 'active_icon': old if preserved else target,
        }
    tables_path.write_text(json.dumps(tables, ensure_ascii=False, indent=2)+'\n', encoding='utf8', newline='\n')
    (WEB / 'data/icon_pack_index.json').write_text(json.dumps(index, indent=2)+'\n', encoding='utf8', newline='\n')
    print('Added', len(index['crepis']), 'tool icons; indexed', len(index['deadenvoy_backpacks']), 'backpack icons')


if __name__ == '__main__':
    main()
