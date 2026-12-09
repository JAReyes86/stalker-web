"""Attach game encyclopedia atlas crops to imported dossiers without replacing curated art.
Run after import_anomaly_characters.py; pass unpacked textures as the first argument.
"""
import json, re, sys
from pathlib import Path
from PIL import Image
from import_anomaly_characters import ROOT, MO2, GAME, overlay, xml, TARGET

def main():
    textures = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT/'.tmp-web-check/anomaly-ui/textures'
    ini = (MO2/'ModOrganizer.ini').read_text(encoding='utf-8', errors='replace')
    profile = re.search(r'^selected_profile=@ByteArray\((.*?)\)', ini, re.M).group(1)
    files, enabled = overlay(ROOT/'.tmp-web-check/anomaly-configs/configs', GAME, MO2/'mods', MO2/'profiles'/profile/'modlist.txt')
    descriptors = [p for rel,p in files.items() if rel.startswith('ui/textures_descr/') and 'encyclopedia' in rel]
    index = {}
    for desc in sorted(descriptors):
        root = xml(desc)
        if root is None: continue
        for file in root.iter('file'):
            name = (file.get('name') or '').replace('\\','/') + '.dds'
            if not name.startswith('ui/guide/encyclopedia_characters'): continue
            for item in file.findall('texture'):
                if item.get('id'): index[item.get('id')] = (name, item.attrib)
    data = json.loads(TARGET.read_text(encoding='utf-8')); count = 0
    for entry in data['entries']:
        ident = entry.get('anomaly_pda_id')
        if not ident or entry.get('image') or ident+'_image' not in index: continue
        name, attr = index[ident+'_image']
        source = textures/name
        loose = GAME.parent/'textures'/name
        if loose.exists(): source = loose
        for mod in reversed(enabled):
            override = MO2/'mods'/mod/'gamedata/textures'/name
            if override.exists(): source = override
        try:
            x,y,width,height = (int(attr[k]) for k in ('x','y','width','height'))
            if width < 1 or height < 1: continue
            with Image.open(source) as image:
                if x+width > image.width or y+height > image.height: continue
                dest = ROOT/'docs/assets/encyclopedia/anomaly'/f'{ident}.png'
                dest.parent.mkdir(parents=True, exist_ok=True)
                image.crop((x,y,x+width,y+height)).save(dest)
            entry['image'] = dest.relative_to(ROOT/'docs').as_posix(); count += 1
        except (OSError, KeyError, ValueError): continue
    TARGET.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(f'Extracted {count} PDA encyclopedia portraits; existing artwork retained.')
if __name__ == '__main__': main()
