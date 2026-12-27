#!/usr/bin/env python3
"""Writes src/services/skillTiers.json: which bundled skills need a paid key.

  python3 scripts/build-skill-tiers.py [--safe-library DIR]

Free names come from the Free skill library, Pro names from the Pro library. A skill in the
Pro library but not the Free one needs a Pro key. Of those, MANAGER skills (the ones built on
the Year Notes and team journal tools, plus the leader and team planning skills) need a
Manage or Team key. The list is explicit (MANAGER below); a new skill that uses the manager tools stops the script until it is placed. Run it when the suite is rebuilt, then commit the result.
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
# Rule (decided 2026-12-26): a skill only a manager needs belongs to Manage and Team. A skill an
# individual contributor also uses, even when its result goes to a manager, stays in Pro.
MANAGER = {
    # a manager's own work with people and team records
    'coach-person', 'performance-input', 'team-journal', 'team-goals', 'team-health', 'review-team',
    'production-tracker', 'report-up',
    # leaders of managers and of organizations
    'lead-managers', 'org-brief', 'org-sensemaking', 'review-portfolio',
    # Year Notes, which runs on the manager tools
    'year-notes', 'year-notes-award', 'year-notes-drafts', 'year-notes-evidence', 'year-notes-prep', 'year-notes-pulse',
}
# Pro skills that only touch the Year Notes or team journal tools as an option.
OPTIONAL_TOOL_USE = {'brag-sheet', 'find-vignettes', 'one-on-one-prep'}
manager = set(MANAGER)
# A new skill built on the manager tools must be placed on purpose, not by accident.
for name in set(pro) - set(free):
    text = open(pro[name], encoding='utf-8').read()
    if name not in manager and name not in OPTIONAL_TOOL_USE and re.search(r'`year_notes`|`team_journal`|marginalia_year_notes', text):
        sys.exit(f'{name} uses the manager tools: add it to MANAGER or OPTIONAL_TOOL_USE in {os.path.basename(__file__)}.')
manager &= set(pro) - set(free)
paid = sorted(set(pro) - set(free) - manager)
out = {'version': 1, 'pro': paid, 'manager': sorted(manager)}
path = os.path.join(root, 'src', 'services', 'skillTiers.json')
open(path, 'w').write(json.dumps(out, indent=1) + '\n')
print(f'free {len(free)}, pro-only {len(paid)}, manager {len(manager)} -> {path}')
