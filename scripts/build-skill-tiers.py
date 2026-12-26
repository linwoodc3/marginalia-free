#!/usr/bin/env python3
"""Writes src/services/skillTiers.json: which bundled skills need a paid key.

  python3 scripts/build-skill-tiers.py [--safe-library DIR]

Free names come from the Free skill library, Pro names from the Pro library. A skill in the
Pro library but not the Free one needs a Pro key. Of those, MANAGER skills (the ones built on
the Year Notes and team journal tools, plus the leader and team planning skills) need a
Manage or Team key. Run it when the suite is rebuilt, then commit the result.
"""
import glob, json, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
lib = os.path.join(root, '..', 'synced', 'knowledge-work-safe')
if '--safe-library' in sys.argv:
    lib = sys.argv[sys.argv.index('--safe-library') + 1]

def skills(edition):
    return {f.split('/')[-2]: f for f in glob.glob(os.path.join(lib, edition, '*', 'skills', '*', 'SKILL.md'))}

free, pro = skills('free'), skills('pro')
if not free or not pro:
    sys.exit('Both the free and pro skill libraries are needed under ' + lib)
# Personal career records are for everyone with Pro; they only touch the manager tools optionally.
PERSONAL = {'brag-sheet', 'find-vignettes'}
LEADER = {'lead-managers', 'team-goals', 'team-health'}
manager = set(LEADER)
for name in set(pro) - set(free):
    text = open(pro[name], encoding='utf-8').read()
    if name not in PERSONAL and re.search(r'year_notes|team_journal', text):
        manager.add(name)
manager &= set(pro) - set(free)
paid = sorted(set(pro) - set(free) - manager)
out = {'version': 1, 'pro': paid, 'manager': sorted(manager)}
path = os.path.join(root, 'src', 'services', 'skillTiers.json')
open(path, 'w').write(json.dumps(out, indent=1) + '\n')
print(f'free {len(free)}, pro-only {len(paid)}, manager {len(manager)} -> {path}')
