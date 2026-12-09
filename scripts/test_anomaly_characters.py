import tempfile
import unittest
from pathlib import Path
from import_anomaly_characters import clean, key, overlay, extract
import json

class CharacterImportTest(unittest.TestCase):
    def test_clean_game_formatting(self):
        self.assertEqual(clean(r'%c[white]Hello%c[default]\n\nZone'), 'Hello\n\nZone')

    def test_reviewed_voronin_alias(self):
        self.assertEqual(key('General Voronin'), key('Voronin'))

    def test_overlay_and_curated_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); base = root/'base'; mods = root/'mods'; loose = root/'loose'
            rel = Path('text/eng/ui_st_encyclopedia_characters.xml')
            def put(path, content):
                path.parent.mkdir(parents=True, exist_ok=True); path.write_text(content, encoding='utf-8')
            def table(bio):
                return '<string_table><string id="encyclopedia_characters_wolf"><text>Wolf</text></string><string id="encyclopedia_characters_wolf_text"><text>'+bio+'</text></string></string_table>'
            put(base/rel, table('Base entry.'))
            put(mods/'Low/gamedata/configs'/rel, table('Low entry.'))
            put(mods/'High/gamedata/configs'/rel, table('High entry.'))
            profile = root/'modlist.txt'; put(profile, '+High\n+Low\n-Disabled\n')
            target = root/'data.json'; put(target, json.dumps({'categories':['Characters'], 'entries':[{'id':'wolf', 'category':'Characters','title':'Wolf','body':['Curated'], 'image':'portrait.png'}]}))
            report = root/'audit.md'
            extract(base, loose, mods, profile, target, report)
            entry = json.loads(target.read_text(encoding='utf-8'))['entries'][0]
            self.assertEqual(entry['body'], ['Curated'])
            self.assertEqual(entry['image'], 'portrait.png')
            self.assertEqual(entry['anomaly_bio'], ['High entry.'])
            extract(base, loose, mods, profile, target, report)
            self.assertEqual(len(json.loads(target.read_text(encoding='utf-8'))['entries']), 1)

if __name__ == '__main__': unittest.main()
