"""Refresh sheet statistics without recreating reviewed duplicate outfits.

Uses the checked-in review manifest and the Armor Sheet CSV. Run
`python docs/build_offline.py` afterwards to rebuild the offline app.
"""
import csv
import json
import re
from pathlib import Path
from reconcile_armor import DATA, MANIFEST, SHEET, reconcile

KEYS = ['AC', 'Ballistic / Armor Rating', 'Radiation Protection', 'Rupture Protection',
        'Impact Protection', 'Burn Protection', 'Electrical Protection', 'Chemical Protection', 'Psi Protection']
FACTIONS = {'CLS':'clear_sky', 'DLG':'duty', 'FRE':'freedom', 'MRC':'merc',
            'MLT':'monolith', 'LNR':'loner', 'BND':'bandit', 'MIL':'military', 'ECO':'ecologists'}


def display(value, percent=False):
    value = value.strip().replace('11&', '11%')
    if value in ('', '?', 'X'):
        return 'Unknown'
    if percent and re.fullmatch(r'0(?:\.0+)?', value):
        return '0%'
    return value


def main():
    data = json.loads(DATA.read_text(encoding='utf8'))
    matches = json.loads(MANIFEST.read_text(encoding='utf8'))['matches']
    entries = data['viewer_items']['armor']
    by_id = {item['id']: item for item in entries}
    current_class = None
    with SHEET.open(encoding='utf-8-sig', newline='') as file:
        for row_number, row in enumerate(csv.reader(file), 1):
            if not row or not row[0].strip():
                continue
            name = row[0].strip()
            if name in ('LIGHT ARMOR', 'MEDIUM ARMOR', 'HEAVY ARMOR', 'HELMETS'):
                current_class = name.title()
                continue
            if not current_class or name in ('Armor Name:', 'Helmet Name:') or len(row) < 14:
                continue
            match = matches.get(str(row_number))
            sheet_id = f'sheet_armor_{row_number}'
            item_id = match['outfit_id'] if match else sheet_id
            if match and match['sheet_name'] != name:
                raise ValueError(f'Sheet row {row_number} changed; review its mapping before importing')
            item = by_id.get(item_id)
            if item is None:
                if match:
                    raise ValueError(f'Mapped outfit {item_id} is missing')
                item = {'id': sheet_id, 'name':name, 'rarity':'rare', 'weight':1, 'sheet_armor_created':True}
                entries.append(item)
                by_id[item_id] = item
            faction = row[1].strip() or 'N/A'
            tier = display(row[13])
            item.update(sheet_armor=True, sheet_armor_id=sheet_id, sheet_name=name,
                        weight_class=current_class, tier=tier,
                        stats={key:display(value, index >= 2) for index, (key, value) in enumerate(zip(KEYS, row[2:11]))})
            if not match:
                item['name'] = name
            if not item.get('faction') or item['faction'] == 'N/A':
                item['faction'] = faction
            weight = re.search(r'\d+(?:\.\d+)?', row[11])
            if weight:
                item['weight_kg'] = float(weight.group())
            tier_number = re.match(r'[1-6]', tier)
            if tier_number:
                item['armor_tier'] = int(tier_number.group())
            else:
                item.pop('armor_tier', None)
            if faction in FACTIONS:
                item['corpse_factions'] = [FACTIONS[faction]]
            if faction == 'ECO' and not item.get('tag'):
                item['tag'] = 'Scientific Equipment'
            if item.get('economy_price') is None and not item.get('cost'):
                item['cost'] = display(row[12])
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    reconcile()


if __name__ == '__main__':
    main()
