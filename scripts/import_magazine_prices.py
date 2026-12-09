"""Import unambiguous magazine costs from the locally supplied Redux configs."""
import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'STALKER RP FILES/Anomaly Magazines Redux'
TABLES = ROOT / 'docs/data/loot_tables.json'


def main():
    if not SOURCE.is_dir():
        raise FileNotFoundError(SOURCE)
    costs = defaultdict(set)
    for path in SOURCE.rglob('*.ltx'):
        section = None
        for line in path.read_text(encoding='utf-8-sig', errors='replace').splitlines():
            line = line.split(';', 1)[0].strip()
            match = re.match(r'^\[([^]]+)\]', line)
            if match:
                section = match.group(1)
            match = re.match(r'^cost\s*=\s*(\d+)\s*$', line, re.I)
            if match and section and section.startswith('mag_'):
                costs[section].add(int(match.group(1)))
    data = json.loads(TABLES.read_text(encoding='utf-8'))
    magazines = [item for pool in ('items', 'viewer_items') for entries in data[pool].values()
                 for item in entries if item['id'].startswith('mag_')]
    imported = 0
    for item in magazines:
        values = costs[item['id']]
        def positive_price(value):
            try:
                text = re.sub(r'\s*(?:₽|RU|RUB)$', '', str(value).strip(), flags=re.I)
                return float(text.replace(',', '')) > 0
            except (ValueError, TypeError):
                return False
        if len(values) == 1 and not any(positive_price(item.get(k)) for k in ('economy_price', 'cost')):
            item['economy_price'] = next(iter(values))
            imported += 1
    TABLES.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Imported {imported}; unmatched: {[i["id"] for i in magazines if not costs[i["id"]]]}; ambiguous: {[(i["id"], sorted(costs[i["id"]])) for i in magazines if len(costs[i["id"]]) > 1]}')


if __name__ == '__main__':
    main()
