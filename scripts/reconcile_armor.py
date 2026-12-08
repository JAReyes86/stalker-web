"""Reconcile reviewed Armor Sheet pairs and write the audit report.

Run after importing the sheet; reviewed pairs live in docs/data/armor_sheet_matches.json.
The sheet-only IDs are kept as aliases in metadata, not as duplicate loot entries.
"""
import copy
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'docs/data/loot_tables.json'
MANIFEST = ROOT / 'docs/data/armor_sheet_matches.json'
SHEET = ROOT / 'STALKER RP FILES/S-15 Armor Sheet - Armor Sheet.csv'
REPORT = ROOT / 'armor-reconciliation-report.md'
FIELDS = ('weight_class', 'tier', 'stats', 'weight_kg', 'armor_tier', 'armor_category', 'corpse_factions')


def esc(text):
    return str(text or '').replace('|', '\\|').replace('\n', ' ')


def reconcile():
    data = json.loads(DATA.read_text(encoding='utf8'))
    manifest = json.loads(MANIFEST.read_text(encoding='utf8'))
    matches = manifest['matches']
    armor = data['viewer_items']['armor']
    by_id = {item['id']: item for item in armor}
    # Correct prior aliases: these rows belong to distinct, currently unmatched gear.
    for row, outfit_id in ((6, 'novice_outfit_camo'), (12, 'merc_scout_outfit')):
        old = by_id[outfit_id]
        sheet_id = f'sheet_armor_{row}'
        if old.get('sheet_armor') and not old.get('sheet_armor_id') and sheet_id not in by_id:
            sheet = {key: copy.deepcopy(old[key]) for key in ('rarity', 'weight', 'weight_class', 'faction', 'tier', 'stats', 'cost', 'weight_kg', 'armor_tier', 'corpse_factions', 'armor_category') if key in old}
            sheet.update(id=sheet_id, name=old['name'], sheet_armor=True, sheet_armor_created=True)
            armor.append(sheet)
            by_id[sheet_id] = sheet
    redirects = {}
    for row, match in matches.items():
        old_id = f'sheet_armor_{row}'
        target = by_id[match['outfit_id']]
        sheet = by_id.get(old_id)
        if sheet:
            for key in FIELDS:
                if key in sheet:
                    target[key] = copy.deepcopy(sheet[key])
            if not target.get('faction') or target['faction'] == 'N/A':
                target['faction'] = sheet.get('faction', target.get('faction'))
            if not target.get('rarity') and sheet.get('rarity'):
                target['rarity'] = sheet['rarity']
            if not target.get('tag') and sheet.get('tag'):
                target['tag'] = sheet['tag']
            # Keep the actual outfit price; only retain sheet cost if no outfit cost exists.
            if not target.get('cost') and sheet.get('cost'):
                target['cost'] = sheet['cost']
            if row in ('7', '18'):
                target['name'] = match['sheet_name']
            redirects[old_id] = target['id']
        target['sheet_armor'] = True
        target['sheet_armor_id'] = old_id
        target['sheet_name'] = match['sheet_name']
    data['viewer_items']['armor'] = [item for item in armor if item['id'] not in redirects]
    # Redirect references in other pools and nested structures, not descriptions or free text.
    def replace(value):
        if isinstance(value, dict):
            result = {}
            for key, val in value.items():
                new_key = redirects.get(key, key)
                if new_key in result:
                    raise ValueError(f'Conflicting references after redirect: {new_key}')
                result[new_key] = val if key == 'sheet_armor_id' else replace(val)
            return result
        if isinstance(value, list):
            return [replace(val) for val in value]
        return redirects.get(value, value) if isinstance(value, str) else value
    data = replace(data)
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    rows = list(csv.reader(SHEET.open(encoding='utf-8-sig', newline='')))
    current = data['viewer_items']['armor']
    sheet_only = [item for item in current if item['id'].startswith('sheet_armor_')]
    outfit_only = [item for item in current if not item['id'].startswith('sheet_armor_') and not item.get('sheet_armor_id')]
    lines = ['# Armor reconciliation audit', '',
             'Source: S-15 Armor Sheet, existing catalog descriptions, base Anomaly English localization, and reviewed variant IDs.',
             'A shared icon alone is not treated as evidence of an identical item. Existing primary IDs, icons, prices and descriptions are retained.', '',
             f'{len(matches)} matched sheet rows; {len(sheet_only)} unmatched sheet entries; {len(outfit_only)} unmatched outfit entries.', '',
             '## Matched sheet rows', '', '| Sheet ID | Sheet name | Outfit ID | Anomaly localization | Evidence |', '| --- | --- | --- | --- | --- |']
    for row, m in matches.items():
        lines.append(f"| sheet_armor_{row} | {esc(m['sheet_name'])} | {esc(m['outfit_id'])} | {esc(m.get('anomaly_name'))} | {esc(m['method'])} |")
    lines += ['', '## Unmatched sheet entries (retained)', '', '| Sheet ID | Sheet name | Faction |', '| --- | --- | --- |']
    for item in sorted(sheet_only, key=lambda x:int(x['id'].split('_')[-1])):
        lines.append(f"| {item['id']} | {esc(item['name'])} | {esc(item.get('faction'))} |")
    lines += ['', '## Unmatched outfit entries (retained)', '', '| Outfit ID | Catalog name | Faction |', '| --- | --- | --- |']
    for item in sorted(outfit_only, key=lambda x:x['id']):
        lines.append(f"| {esc(item['id'])} | {esc(item['name'])} | {esc(item.get('faction'))} |")
    lines += ['', '## Review notes', ''] + [f'- {note}' for note in manifest['notes']]
    REPORT.write_text('\n'.join(lines) + '\n', encoding='utf8')
    print(f"Reconciled {len(redirects)} duplicate entries; {len(sheet_only)} sheet entries and {len(outfit_only)} outfits unmatched.")


if __name__ == '__main__':
    reconcile()
