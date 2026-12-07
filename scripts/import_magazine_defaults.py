"""Import default magazine assignments from the local Magazines Redux addon."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TABLES = ROOT / 'docs/data/loot_tables.json'
SOURCE = ROOT / 'STALKER RP FILES/Anomaly Magazines Redux/gamedata/configs/magazines/weapons'


def import_defaults():
    data = json.loads(TABLES.read_text(encoding='utf8'))
    valid = {item['id'] for item in data['viewer_items']['ammo'] if item.get('magazine_bonus')}
    sections = {}
    for file in sorted(SOURCE.glob('*.ltx')):
        section = None
        for line in file.read_text(encoding='utf-8-sig', errors='replace').splitlines():
            line = line.split(';', 1)[0].strip()
            match = re.match(r'^\[([^]]+)\]\s*(?::\s*([\w,]+))?', line)
            if match:
                key, parent = match.groups()
                section = sections.setdefault(key, {'parent': None, 'default': None})
                section['parent'] = parent or section['parent']
            elif section:
                match = re.match(r'^default_mag\s*=\s*([^\s,]+)', line)
                if match:
                    section['default'] = match.group(1)

    def resolve(key, seen=()):
        if key in seen or key not in sections:
            return None
        section = sections[key]
        return section['default'] or resolve((section['parent'] or '').split(',')[0], (*seen, key))

    count = 0
    for weapon in data['viewer_items']['weapons']:
        # The catalog's alternate Vz. 61 lacks an addon section but shares its base model.
        source_id = {'wpn_vz61_alt': 'wpn_vz61'}.get(weapon['id'], weapon['id'])
        magazine = resolve(source_id)
        weapon.pop('magazine_ids', None)
        if magazine in valid:
            weapon['magazine_ids'] = [magazine]
            count += 1
    TABLES.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(f'Imported defaults for {count} of {len(data["viewer_items"]["weapons"])} weapons.')


if __name__ == '__main__':
    import_defaults()
