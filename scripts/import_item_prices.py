"""Resolve catalog prices: Economy Overhaul > New Zone Junk > base Anomaly.

Usage: python scripts/import_item_prices.py [path-to-extracted-configs]
Without an argument, the game's config archive is unpacked into a temporary directory.
Only unambiguous localized names are matched; explicit IDs always take priority.
"""
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GAME = Path('C:/ANOMALY')
TARGET = ROOT / 'docs/data/loot_tables.json'
JUNK = ROOT / 'STALKER RP FILES/Data New Zone Junk Update 2/gamedata/configs'
OVERHAUL = ROOT / 'STALKER RP FILES/Economy Overhaul/gamedata/configs'
ALIASES = {
    'itm_motorola_razr_v3': 'nj_motorola', 'itm_acoustics_analyzer': 'nj_acanalyser',
    'itm_psy_emission_analyzer': 'nj_psy_analyser', 'itm_lada_alternator': 'nj_alternator',
    'itm_lada_radiator': 'nj_radiator', 'itm_moskvich_fuel_pump': 'nj_fuelpump',
    'itm_soviet_control_panel': 'nj_control_panel', 'itm_copper_pipe': 'nj_coppipes',
    'itm_gold_chain': 'nj_goldchain', 'itm_gold_ring': 'nj_goldring', 'itm_gold_tooth': 'nj_goldtooth',
    'itm_old_rifle_sling': 'nj_sling', 'itm_pair_of_socks': 'nj_socks',
    'itm_soviet_dosimeter': 'nj_soviet_dosimeter', 'itm_sparkplug': 'nj_sparkplug',
    'itm_wd40': 'nj_wd40', 'itm_deck_of_cards': 'nj_cards',
    'itm_book': 'nj_book1', 'itm_paper_note': 'nj_note1', 'itm_newspaper': 'nj_newspaper1',
    'itm_map_secret_passages': 'nj_maps2', 'itm_map_settlements': 'nj_maps3', 'itm_map_zone': 'nj_maps4',
}


def normalize(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', value).casefold() if c.isalnum())


def read_sections(paths):
    sections = {}
    for path in sorted(paths):
        current = None
        for line in path.read_text(encoding='utf-8-sig', errors='replace').splitlines():
            line = line.split(';', 1)[0].strip()
            header = re.fullmatch(r'\[([^]]+)\](?:\s*:\s*(.*))?', line)
            if header:
                current = header.group(1)
                sections[current] = {'parents': [p.strip() for p in (header.group(2) or '').split(',')], 'fields': {}}
            elif current and '=' in line:
                key, value = line.split('=', 1)
                sections[current]['fields'][key.strip().lower()] = value.strip()
    return sections


def field(sections, section, key, seen=frozenset()):
    if section in seen or section not in sections:
        return None
    entry = sections[section]
    if key in entry['fields']:
        return entry['fields'][key]
    for parent in entry['parents']:
        value = field(sections, parent, key, seen | {section})
        if value is not None:
            return value
    return None


def price(sections, section):
    value = field(sections, section, 'cost')
    return int(value) if value is not None and re.fullmatch(r'\d+', value) else None


def title_index(sections, xml_files, prefix=None):
    strings = defaultdict(set)
    for path in sorted(xml_files):
        try:
            tree = ET.parse(path)
        except (ET.ParseError, UnicodeError):
            continue
        for entry in tree.getroot().findall('string'):
            text = entry.find('text')
            if text is not None:
                strings[entry.get('id')].add(''.join(text.itertext()).strip())
    titles = defaultdict(set)
    for section in sections:
        if prefix and not section.startswith(prefix):
            continue
        for name in strings.get(field(sections, section, 'inv_name'), ()):
            if name and price(sections, section) is not None:
                titles[normalize(name)].add(section)
    return titles


def unique_title(index, item):
    candidates = index.get(normalize(item['name']), set())
    return next(iter(candidates)) if len(candidates) == 1 else None


def resolve_price(item_id, base_id, junk_id, base, junk, overhaul):
    """Return the first available price, including zero, in source priority order."""
    candidates = [(price(overhaul, key), 'overhaul') for key in (item_id, junk_id, base_id) if key]
    if junk_id:
        candidates.append((price(junk, junk_id), 'junk'))
    if base_id:
        candidates.append((price(base, base_id), 'base'))
    return next(((value, source) for value, source in candidates if value is not None), (None, None))


def run(configs):
    base = read_sections((configs / 'items').rglob('*.ltx'))
    overhaul = read_sections(OVERHAUL.rglob('*.ltx'))
    junk = read_sections(JUNK.rglob('*.ltx'))
    base_titles = title_index(base, (configs / 'text/eng').glob('*.xml'))
    junk_titles = title_index(junk, [JUNK / 'text/eng/st_nj_items.xml'], 'nj_')
    data = json.loads(TARGET.read_text(encoding='utf-8'))
    counts = Counter()
    for group in ('items', 'viewer_items'):
        for category, entries in data.get(group, {}).items():
            for item in entries:
                item_id = item['id']
                base_id = item_id if item_id in base else unique_title(base_titles, item)
                junk_id = None
                if category == 'junk' and item.get('viewer_category', 'junk') == 'junk':
                    junk_id = ALIASES.get(item_id)
                    if not junk_id and item_id.startswith('nj_') and item_id in junk:
                        junk_id = item_id
                    if not junk_id:
                        junk_id = unique_title(junk_titles, item)
                value, source = resolve_price(item_id, base_id, junk_id, base, junk, overhaul)
                if value is not None:
                    item['economy_price'] = value
                    counts[source] += 1
    TARGET.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Resolved prices:', dict(counts))


def main():
    if len(sys.argv) > 1:
        run(Path(sys.argv[1]))
    else:
        with tempfile.TemporaryDirectory(prefix='stalkerweb-anomaly-') as directory:
            subprocess.run([str(GAME / 'tools/converter.exe'), '-unpack', '-xdb',
                            str(GAME / 'db/configs/configs.db0'), '-dir', directory],
                           cwd=GAME / 'tools', check=True)
            run(Path(directory) / 'configs')


if __name__ == '__main__':
    main()
