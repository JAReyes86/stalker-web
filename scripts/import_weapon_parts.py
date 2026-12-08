"""Import Anomaly conditional weapon parts from unpacked configs (optionally an MRAA patch)."""
import argparse
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from extract_item_icons import read_ltx

ROOT = Path(__file__).resolve().parents[1]
TABLES = ROOT / 'docs/data/loot_tables.json'
GENERIC = re.compile(r'^(?:Weapon (?:barrel|bolt|bolt carrier|gas tube|trigger components)|Pistol (?:spring|barrel|trigger)) \d+$', re.I)


def conditional_parts(path):
    current = None
    result = {}
    for raw in path.read_text(encoding='cp1251', errors='replace').splitlines():
        line = raw.partition(';')[0].strip()
        match = re.match(r'^!?\[([^]]+)\]', line)
        if match:
            current = match.group(1).lower()
        elif current == 'con_parts_list' and '=' in line:
            weapon, value = (part.strip().lower() for part in line.split('=', 1))
            if weapon.startswith('wpn_'):
                parts = [part.strip() for part in value.split(',') if part.strip()]
                if parts and all(re.fullmatch(r'prt_w_[a-z0-9_]+', part) for part in parts):
                    result[weapon] = parts
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('configs', type=Path, help='Unpacked Anomaly configs directory')
    parser.add_argument('--mraa', type=Path, help='Optional active MRAA DLTX parts patch')
    args = parser.parse_args()
    strings = {}
    for entry in ET.parse(args.configs / 'text/eng/st_items_parts.xml').iter('string'):
        if entry.get('id') and entry.find('text') is not None:
            strings[entry.get('id')] = ' '.join(''.join(entry.find('text').itertext()).replace('\\n', ' ').split())
    definitions = read_ltx(args.configs / 'items/items/items_parts.ltx')
    data = json.loads(TABLES.read_text(encoding='utf8'))
    parts = {item['id']: item for item in data['items']['parts'] if item['id'].startswith('prt_w_')}
    changed = 0
    for ident, item in parts.items():
        values = definitions.get(ident, ([], {}))[1]
        name = strings.get(values.get('inv_name'), '')
        description = strings.get(values.get('description'), '')
        if name and (not item.get('name') or item['name'] == ident or GENERIC.fullmatch(item['name'])):
            item['name'] = name
            changed += 1
        if description and description.strip('. ') and not item.get('description'):
            item['description'] = description
    mapping = conditional_parts(args.configs / 'items/settings/parts.ltx')
    if args.mraa:
        mapping.update(conditional_parts(args.mraa))
    matched = 0
    for weapon in data['viewer_items']['weapons']:
        entries = mapping.get(weapon['id'])
        if entries and all(part in parts for part in entries):
            weapon['compatible_parts'] = entries
            matched += 1
    TABLES.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8', newline='\n')
    print(f'{changed} names resolved; {matched} weapons mapped')


if __name__ == '__main__':
    main()
