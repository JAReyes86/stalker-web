import json, re, xml.etree.ElementTree as ET
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
GAME=ROOT/'.tmp-web-check/anomaly-configs/configs'
ADD=ROOT/'STALKER RP FILES/Anomaly Magazines Redux/gamedata/configs'
TABLE=ROOT/'docs/data/loot_tables.json'

def sections(files):
    result={}
    for file in sorted(files):
        current=None
        for line in file.read_text(encoding='utf-8-sig',errors='replace').splitlines():
            line=line.split(';',1)[0].strip()
            m=re.match(r'^\[([^]]+)\]\s*(?::\s*([^\s]+))?',line)
            if m:
                current=result.setdefault(m.group(1), {'parents':[], 'values':{}})
                if m.group(2): current['parents']=m.group(2).split(',')
            elif current and '=' in line:
                k,v=line.split('=',1); current['values'][k.strip()]=v.strip()
    return result

def resolve(data,key,seen=()):
    if key in seen or key not in data: return {}
    section=data[key]; values={}
    for parent in reversed(section['parents']): values.update(resolve(data,parent,seen+(key,)))
    values.update(section['values']); return values

def translations(path):
    result={}
    for file in path.glob('*.xml'):
        try:
            root=ET.parse(file).getroot()
            for e in root.findall('.//string'):
                text=e.findtext('text')
                if text: result[e.get('id')]=' '.join(text.split())
        except (ET.ParseError,UnicodeError): pass
    return result

def main():
    if not GAME.exists(): raise SystemExit('Unpack C:/ANOMALY/db/configs/configs.db0 into .tmp-web-check/anomaly-configs first (see C:/ANOMALY/tools/db_unpacker.bat).')
    game=sections(GAME.rglob('*.ltx'))
    weapons=sections((ADD/'magazines/weapons').glob('*.ltx'))
    mags=sections((ADD/'items/weapons/magazines2').glob('*.ltx'))
    names=translations(GAME/'text/eng'); names.update(translations(ADD/'text/eng'))
    data=json.loads(TABLE.read_text(encoding='utf8'))
    index={i['id']:i for group in [*data['items'].values(),*data['viewer_items'].values()] for i in group}
    def entry(id, source):
        if id in index: return {'id':id,'name':index[id]['name']}
        if id.endswith('_verybad') and id[:-8] in index:
            return {'id':id,'name':index[id[:-8]]['name'] + ' (Very worn)'}
        label=names.get(resolve(source,id).get('inv_name',''))
        if not label: label=re.sub(r'^(ammo_|mag_)','',id).replace('_',' ').upper()
        return {'id':id,'name':label}
    for w in data['viewer_items']['weapons']:
        sid={'wpn_vz61_alt':'wpn_vz61'}.get(w['id'],w['id'])
        config=resolve(game,sid)
        ammo=[x.strip() for x in config.get('ammo_class','').split(',') if x.strip() and x.strip().startswith('ammo_')]
        w['compatible_ammo']=[entry(x,game) for x in dict.fromkeys(ammo)]
        mapping=resolve(weapons,sid)
        # Only the unmodified weapon's ammo class determines its magazine base type.
        types={mapping[x] for x in ammo if x in mapping}
        ids=[id for id in mags if id.startswith('mag_') and resolve(mags,id).get('base_type') in types]
        w['compatible_magazines']=[entry(id,mags) for id in ids]
    TABLE.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print('Weapons:',len(data['viewer_items']['weapons']),'with ammo:',sum(bool(w['compatible_ammo']) for w in data['viewer_items']['weapons']),'with magazines:',sum(bool(w['compatible_magazines']) for w in data['viewer_items']['weapons']))
if __name__=='__main__': main()
