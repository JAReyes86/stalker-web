"""Import the public armor sheet; run with Python and openpyxl installed."""
import csv
import json
import re
from difflib import SequenceMatcher
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'STALKER RP FILES'
DATA = ROOT / 'docs/data/loot_tables.json'
FACTIONS = {'CLS':'clear_sky', 'DLG':'duty', 'FRE':'freedom', 'MRC':'merc',
            'MLT':'monolith', 'LNR':'loner', 'BND':'bandit', 'MIL':'military',
            'ECO':'ecologists'}
KEYS = ['AC', 'Ballistic / Armor Rating', 'Radiation Protection', 'Rupture Protection',
        'Impact Protection', 'Burn Protection', 'Electrical Protection', 'Chemical Protection', 'Psi Protection']
ALIASES = {
    "Tourist's Jacket": 'novice_outfit_tourist', "Camo Tourist's Jacket": 'novice_outfit_camo',
    '[CS] Leather Jacket': 'cs_novice_outfit', '[DLG] Leather Jacket': 'dolg_novice_outfit',
    '[FRE] Leather Jacket': 'svoboda_novice_outfit', '[MRC] Leather Jacket': 'merc_scout_outfit',
    'Predator Stalker Suit': 'stalker_predator_outfit', 'Armored Leather Jacket': 'bandit_novice_outfit',
    'Military Service Outfit': 'army_outfit', 'Overcoat': 'trenchcoat_outfit',
    'Heavy Overcoat': 'trenchcoat_brown_outfit', 'NBC Suit': 'nbc_outfit',
    'Looted NBC Suit': 'bandit_nbc_outfit', 'CS-NBC Body Armor': 'cs_nbc_outfit',
    'Mercenary NBC Suit': 'nbc_merc_outfit', 'Monolith Scientific Suit': 'monolith_scientific_outfit',
    'Mercenary ACE Suit': 'merc_ace_outfit', 'Scientific Exoskeleton': 'ecolog_exo_outfit',
    'Heisted Exoskeleton': 'bandit_exo_outfit', 'CS-4UZ Exoskeleton': 'cs_exo_outfit',
    'Mercenary Exoskeleton': 'merc_exo_outfit', 'Military Stalker Exoskeleton': 'military_exo_outfit',
    'Military Stalker Nosorog': 'army_nosorog_outfit', 'Mercenary Nosorog': 'merc_nosorog_outfit',
    'PNG-4UZ Nosorog': 'dolg_nosorog_outfit', 'Mercenary Grassland Exosuit': 'exo_merc_grass_outfit',
    'Mercenary Woodland Exosuit': 'exo_merc_wood_outfit', 'Woodland Exosuit': 'exo_wood_outfit',
    'Exosuit': 'exolight_outfit', 'Mercenary SEVA Suit': 'merc_scientific_outfit',
    '"Salamander" Stalker Suit': 'stalker_salamander_outfit',
    '"Tigerstripe" Stalker Suit': 'stalker_tigerstripe_outfit',
    '"Graphite" Stalker Suit': 'stalker_graphite_outfit',
    '"Drought" Stalker Suit': 'stalker_drought_outfit',
    '"Autumn" Stalker Suit': 'stalker_autumn_outfit', '"Bear" Stalker Suit': 'stalker_bear_outfit',
    '"Nomad" Stalker Suit': 'nomad_outfit', '"Wastelander" Stalker Suit': 'wastelander_outfit',
}

def norm(text):
    return re.sub(r'[^a-z0-9]+', '', text.lower())

def display(cell, percent=False):
    value = cell.value
    if value is None or str(value).strip() in ('?', 'X', ''):
        return 'Unknown'
    if isinstance(value, (int, float)):
        if percent:
            return f'{value * 100:g}%'
        return f'{value:g}'
    return str(value).strip().replace('11&', '11%')

def comparable(value):
    value = str(value).strip().replace('11&', '11%').replace(',', '').replace('₽', '').replace('kg', '').strip()
    if value in ('', '?', 'X', 'Unknown'):
        return None
    try:
        return float(value.rstrip('%'))
    except ValueError:
        return value.casefold()

def main():
    workbook = openpyxl.load_workbook(SOURCE / 'S-15 Armor Sheet.xlsx', data_only=True)
    sheet = workbook['Armor Sheet']
    with (SOURCE / 'S-15 Armor Sheet - Armor Sheet.csv').open(encoding='utf-8-sig', newline='') as f:
        csv_rows = list(csv.reader(f))
    data = json.loads(DATA.read_text(encoding='utf-8'))
    entries = [entry for entry in data['viewer_items']['armor'] if not entry.get('sheet_armor_created')]
    for entry in entries:
        if entry.get('sheet_armor'):
            entry['name'] = entry['id'].replace('_outfit', '').replace('_', ' ').title() + ' Suit'
            for key in ('sheet_armor', 'weight_class', 'faction', 'tier', 'stats', 'cost', 'weight_kg'):
                entry.pop(key, None)
    originals = list(entries)
    used = set()
    unmatched = []
    count = 0
    csv_mismatches = []
    csv_value_mismatches = []
    weight_class = None
    for row in sheet.iter_rows(min_col=1, max_col=14):
        name = row[0].value
        if not isinstance(name, str) or not name.strip():
            continue
        name = name.strip()
        if name in ('LIGHT ARMOR', 'MEDIUM ARMOR', 'HEAVY ARMOR', 'HELMETS'):
            weight_class = name.title()
            continue
        if not weight_class or name in ('Armor Name:', 'Helmet Name:'):
            continue
        if row[0].row <= len(csv_rows) and csv_rows[row[0].row - 1][0].strip() != name:
            csv_mismatches.append(row[0].row)
        if row[0].row <= len(csv_rows):
            csv_row = csv_rows[row[0].row - 1]
            for column in range(1, min(14, len(csv_row))):
                excel_value = display(row[column], 4 <= column <= 10)
                if comparable(excel_value) != comparable(csv_row[column]):
                    csv_value_mismatches.append(f'{row[0].row}:{column + 1}')
        faction = str(row[1].value or 'N/A').strip()
        tier = display(row[13])
        # Only an unambiguous close name is matched; otherwise use the viewer placeholder.
        candidates = [(SequenceMatcher(None, norm(name), norm(item['name'])).ratio(), item)
                      for item in originals if item['id'] not in used]
        candidates.sort(key=lambda pair: pair[0], reverse=True)
        matched = candidates and candidates[0][0] >= .90 and (len(candidates) < 2 or candidates[0][0] > candidates[1][0])
        item = next((entry for entry in originals if entry['id'] == ALIASES.get(name) and entry['id'] not in used), None)
        if item is None and matched:
            item = candidates[0][1]
        if item:
            used.add(item['id'])
        else:
            unmatched.append(name)
            item = {'id': 'sheet_armor_' + str(row[0].row), 'rarity':'rare', 'weight':1, 'sheet_armor_created':True}
            entries.append(item)
        item.update(name=name, weight_class=weight_class, faction=faction, tier=tier,
                    stats={key:display(cell, index >= 2) for index, (key, cell) in enumerate(zip(KEYS, row[2:11]))},
                    cost=display(row[12]), sheet_armor=True)
        weight = re.search(r'\d+(?:\.\d+)?', str(row[11].value or ''))
        if weight:
            item['weight_kg'] = float(weight.group())
        match = re.match(r'([1-6])', tier)
        if match:
            item['armor_tier'] = int(match.group(1))
        else:
            item.pop('armor_tier', None)
        item.pop('corpse_factions', None)
        if faction in FACTIONS:
            item['corpse_factions'] = [FACTIONS[faction]]
        if faction == 'ECO':
            item['tag'] = 'Scientific Equipment'
        count += 1
    data['viewer_items']['armor'] = entries
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'tabs':workbook.sheetnames, 'parsed':count, 'csv_name_mismatch_rows':csv_mismatches,
                      'csv_value_mismatches':csv_value_mismatches,
                      'unmatched_icons':unmatched}, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
