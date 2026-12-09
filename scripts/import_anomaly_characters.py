"""Import English Anomaly character dossiers from the active MO2 overlay.

Usage: python scripts/import_anomaly_characters.py [unpacked-configs]
The default cache is .tmp-web-check/anomaly-configs/configs.  MO2's selected
profile is read from ModOrganizer.ini; modlist is high-to-low priority.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GAME = Path('C:/ANOMALY/gamedata/configs')
MO2 = Path('C:/ANOMALY MO2')
TARGET = ROOT / 'docs/data/encyclopedia.json'
REPORT = ROOT / 'ANOMALY_CHARACTER_AUDIT.md'


def clean(value):
    value = re.sub(r'%c\[[^\]]*\]', '', value or '', flags=re.I)
    value = value.replace('\\r', '').replace('\\n', '\n')
    return '\n\n'.join(' '.join(part.split()) for part in re.split(r'\n\s*\n', value) if part.strip())


def key(value):
    normalized = re.sub(r'[^\w]+', '', value.casefold())
    return {'generalvoronin': 'voronin'}.get(normalized, normalized)


def overlay(base, loose, mods, profile):
    """Effective files; MO2 lists the highest priority mod first."""
    files = {}
    def add(directory):
        if directory.exists():
            for path in sorted(directory.rglob('*.xml')):
                files[path.relative_to(directory).as_posix().lower()] = path
    add(base)
    add(loose)
    enabled = [line[1:] for line in profile.read_text(encoding='utf-8-sig').splitlines()
               if line.startswith('+') and not line.endswith('_separator')]
    for name in reversed(enabled):
        add(mods / name / 'gamedata/configs')
    return files, enabled


def xml(path):
    try:
        raw = path.read_bytes()
        try:
            text = raw.decode('utf-8-sig')
        except UnicodeDecodeError:
            text = raw.decode('cp1251')
        # X-Ray accepts comments with repeated dashes and #include directives.
        text = re.sub(r'<!--.*?-->', '', text, flags=re.S)
        text = re.sub(r'^\s*#include[^\n]*', '', text, flags=re.M)
        text = re.sub(r'<\?xml[^?]*\?>', '', text, count=1)
        return ET.fromstring(text)
    except (ET.ParseError, OSError, UnicodeError):
        return None


def extract(base, loose, mods, profile, target, report):
    files, enabled = overlay(base, loose, mods, profile)
    strings = defaultdict(list)
    errors = []
    for rel, path in sorted(files.items()):
        if not rel.startswith('text/eng/'):
            continue
        root = xml(path)
        if root is None:
            errors.append(rel); continue
        for entry in root.findall('string'):
            text = entry.find('text')
            if entry.get('id') and text is not None:
                value = clean(''.join(text.itertext()))
                if value: strings[entry.get('id')].append((value, rel))
    ambiguous = {k for k, vals in strings.items() if len({v for v, _ in vals}) > 1}
    def resolve(value):
        value = clean(value)
        if not value: return ''
        if value in ambiguous: return ''
        if value in strings: return strings[value][0][0]
        # Unresolved localization IDs must never appear as display names or bios.
        if re.fullmatch(r'[\w.-]+', value): return ''
        return value
    data = json.loads(target.read_text(encoding='utf-8'))
    # Generated entries are rebuilt; curated records are never replaced.
    data['entries'] = [e for e in data['entries'] if e.get('source') != 'anomaly-character-import']
    for e in data['entries']:
        e.pop('anomaly_bio', None); e.pop('anomaly_profiles', None); e.pop('anomaly_pda_id', None)
    curated = defaultdict(list)
    for e in data['entries']:
        if e.get('category') == 'Characters': curated[key(e.get('title', ''))].append(e)
    candidates = defaultdict(lambda: {'pda': [], 'profiles': []})
    pda_root = 'encyclopedia_characters_'
    for ident in sorted(strings):
        if not ident.startswith(pda_root) or not ident.endswith('_text'): continue
        title_id = ident[:-5]
        title, bio = resolve(title_id), resolve(ident)
        if title and bio:
            candidates[key(title)]['pda'].append((title, title_id, bio))
    skipped = Counter()
    for rel, path in sorted(files.items()):
        if not rel.startswith('gameplay/') or not Path(rel).name.startswith('character_desc'):
            continue
        root = xml(path)
        if root is None: errors.append(rel); continue
        for char in root.iter('specific_character'):
            ident = char.get('id')
            name = resolve(char.findtext('name'))
            bio = resolve(char.findtext('bio'))
            if not ident or not name or not bio:
                skipped['missing or unresolved name/bio'] += 1; continue
            # Randomized names and placeholder descriptions are not character biographies.
            if len(bio) < 30 or re.search(r'no (?:detailed )?information|no details|information (?:is )?(?:missing|absent)|нет данных|детальная информация отсутствует|\?{3}', bio, re.I) or re.search(r'[А-Яа-яЁё]', bio):
                skipped['placeholder bio'] += 1; continue
            if re.fullmatch(r'(?:stalker|bandit|soldier|mercenary|monolith|zombie|unknown|projection)(?:\s+\d+)?', name, re.I):
                skipped['generic name'] += 1; continue
            profile_entry = {'id':ident, 'community':clean(char.findtext('community')), 'rank':clean(char.findtext('rank')), 'role':clean(char.findtext('class')), 'bio':bio, 'icon':clean(char.findtext('icon'))}
            candidates[key(name)]['profiles'].append((name, profile_entry))
    added = matched = 0
    conflicts = []
    for namekey, group in sorted(candidates.items()):
        pdas = group['pda']; profiles = group['profiles']
        if len(pdas) > 1 or len(curated[namekey]) > 1:
            conflicts.append(namekey); continue
        # Multiple profiles may refer to the same individual. Conflicting bios are not assumed equivalent.
        if not pdas and len({p['bio'] for _, p in profiles}) > 1:
            conflicts.append(namekey); continue
        title = pdas[0][0] if pdas else profiles[0][0]
        if curated[namekey]:
            entry = curated[namekey][0]; matched += 1
        else:
            ident = pdas[0][1] if pdas else profiles[0][1]['id']
            entry = {'id':'anomaly-'+ident, 'category':'Characters', 'title':title, 'body':[], 'tags':[], 'source':'anomaly-character-import'}
            data['entries'].append(entry); added += 1
        if pdas:
            entry['anomaly_pda_id'] = pdas[0][1]
            entry['anomaly_bio'] = pdas[0][2].split('\n\n')
        elif profiles:
            entry['anomaly_bio'] = profiles[0][1]['bio'].split('\n\n')
        if profiles:
            entry['anomaly_profiles'] = [p for _, p in sorted(profiles, key=lambda v:v[1]['id'])]
    target.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    report.write_text('# Anomaly character extraction audit\n\n' +
        f'Profile: {profile.parent.name}. Enabled mods: {len(enabled)}. Effective config XML files: {len(files)}.\n\n' +
        f'Added: {added}. Matched existing curated characters: {matched}. PDA text pairs: {sum(bool(v["pda"]) for v in candidates.values())}. Profile candidates: {sum(len(v["profiles"]) for v in candidates.values())}.\n\n' +
        f'Skipped profiles: {dict(skipped)}. Ambiguous names skipped: {len(conflicts)} ({", ".join(conflicts) or "none"}). Conflicting localization IDs: {len(ambiguous)}. XML parse failures in inspected files: {len(errors)}.\n\n' +
        ('Parse failures: ' + ', '.join(errors) + '\n' if errors else '') +
        '\nExisting curated text and portraits are retained. Profiles with unresolved localization, generic names, placeholder bios, or conflicting same-name biographies are not imported. Character icons are recorded as game IDs, not assumed to be web image paths.\n', encoding='utf-8')
    print(report.read_text(encoding='utf-8'))


def main():
    base = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / '.tmp-web-check/anomaly-configs/configs'
    if not base.is_dir(): raise SystemExit('Pass the unpacked Anomaly configs directory as the first argument.')
    ini = (MO2 / 'ModOrganizer.ini').read_text(encoding='utf-8', errors='replace')
    selected = re.search(r'^selected_profile=@ByteArray\((.*?)\)', ini, re.M)
    if not selected: raise SystemExit('Unable to identify selected MO2 profile.')
    extract(base, GAME, MO2 / 'mods', MO2 / 'profiles' / selected.group(1) / 'modlist.txt', TARGET, REPORT)


if __name__ == '__main__': main()
