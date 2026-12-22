"""Embed maintained tool rules and accepted brief fields into one offline HTML file."""
import argparse
import json
import sys
from pathlib import Path
from urllib.parse import urlparse

SKILL = Path(__file__).resolve().parents[1]
PLUGIN = SKILL.parents[1]
FIELDS = 'topic puzzle scope outside constraints lens question audience significance application alternatives evidence creators challenge unknowns subquestions outline termsA termsB termsC sourceTerms domain searchLog nextAction stopRule revisit purposeStatement deliverUse'.split()

def safe_json(value):
    return json.dumps(value, ensure_ascii=False).replace('<', r'\u003c').replace('>', r'\u003e').replace('&', r'\u0026')

def build(output, seed=None):
    catalog = json.loads((PLUGIN / 'references/search-syntax/tools.json').read_text(encoding="utf-8-sig"))
    seen = set()
    for tool in catalog['tools']:
        if tool['id'] in seen or not tool['id'].isalpha():
            raise ValueError('Tool IDs must be unique alphabetic strings')
        seen.add(tool['id'])
        if tool['kind'] not in {'boolean', 'simple'}:
            raise ValueError('Unsupported query adapter')
        for field in ['url', 'help'] + (['queryUrl'] if 'queryUrl' in tool else []):
            url = urlparse(tool[field])
            if url.scheme != 'https' or not url.netloc:
                raise ValueError(f'Unsafe {field} for {tool["id"]}')
    values = {key: '' for key in FIELDS}
    values['lens'] = 'relationship'
    if seed:
        data = json.loads(Path(seed).read_text(encoding="utf-8-sig"))
        if not isinstance(data, dict) or any(k not in FIELDS or not isinstance(v, str) for k, v in data.items()):
            raise ValueError('Seed must be an object containing only known string fields')
        values.update(data)
        if values['deliverUse'] not in {'', 'revise', 'share', 'notes', 'revisit'}:
            raise ValueError('deliverUse must be revise, share, notes, revisit or empty')
    state = {'schemaVersion': 1, 'fields': values, 'selectedTools': ['ebsco', 'proquest'], 'queryEdits': {}, 'step': 0}
    template = (SKILL / 'assets/research-prep.template.html').read_text(encoding="utf-8-sig")
    html = template.replace('__TOOLS_JSON__', safe_json(catalog)).replace('__SEED_JSON__', safe_json(state))
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding="utf-8")
    print(output)

if __name__ == '__main__':
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True)
    parser.add_argument('--seed')
    args = parser.parse_args()
    build(args.output, args.seed)
