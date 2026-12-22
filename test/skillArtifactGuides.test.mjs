import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'skill-guides-test-'));
const bundle = path.join(dir, 'registry.cjs');
const entry = path.join(dir, 'entry.ts');
await writeFile(entry, ['src/services/skillRegistry.ts', 'src/services/artifactPreview.ts', 'src/services/skillArtifactGuides.ts'].map((file) => `export * from ${JSON.stringify(path.resolve(file))};`).join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.ttf': 'base64', '.txt': 'text' }, logLevel: 'silent' });
const R = createRequire(import.meta.url)(bundle);
const G = JSON.parse(await readFile('src/services/skillArtifactGuides.json', 'utf8'));
test.after(() => rm(dir, { recursive: true, force: true }));
const skill = (name, body = 'Instructions.') => ({ name, body, path: `/external/${name}/SKILL.md`, description: `Use ${name}`, key: name, sourceFolder: '/external' });

test('merged review context skill receives the review case guide', () => {
  assert.match(R.artifactGuideText(skill('review-coordination:review-context-check')), /review-context-check: review/);
  for (const retired of ['context-finder', 'precedent-check', 'rule-check']) {
    assert.equal(Object.hasOwn(G.skills, retired), false);
  }
});

test('every curated guide has a real gallery pattern and a nonempty delivery contract', async () => {
  const gallery = await readFile('assets/visual-gallery.html', 'utf8');
  const ids = new Set([...gallery.matchAll(/^\s*\['([^']+)',/gm)].map((m) => m[1]));
  for (const [name, family] of Object.entries(G.skills)) {
    const guide = G.families[family];
    assert(guide, name);
    assert(guide.type && guide.fields && guide.form, name);
    for (const pattern of guide.gallery) assert(ids.has(pattern), `${name}: gallery pattern ${pattern} must exist`);
  }
});

test('the shared rules reach every profile; each skill\'s guide arrives with the skill', () => {
  const skills = [skill('prepare-meeting', 'x'.repeat(7000)), skill('assumption-stress-test'), skill('so-what-coach')];
  for (const profile of ['fullComputer', 'readOnly', 'vault']) {
    const prompt = R.skillIndexForPrompt(skills, profile);
    assert.match(prompt, /gallery is a design reference/);
    assert.match(prompt, /other named types use the generic/);
    assert.match(prompt, /Never score or rank people/);
    assert.match(prompt, /comes with the skill when you load it/);
    assert.doesNotMatch(prompt, /prepare-meeting: meeting/, 'per-skill routes are not repeated in every message');
  }
  assert.match(R.artifactGuideText(skills[0]), /prepare-meeting: meeting/);
  assert.match(R.artifactGuideText(skills[2]), /Data fields: \{event, audience/);
  assert.match(R.artifactGuideText(skills[1]), /assumption-stress-test: assumptions/);
  assert.match(R.artifactGuideText(skills[2]), /so-what-coach: coach/);
});

test('a skill\'s own guide wins; future custom skills receive a bounded fallback', () => {
  const existing = skill('my-custom-review', '## Artifact guide\nUse my-review-page, ask before saving.');
  const future = skill('brand-new-task');
  const prompt = R.skillIndexForPrompt([existing, future], 'vault');
  assert.doesNotMatch(prompt, /Use my-review-page/, 'the skill\'s own guide arrives when it is loaded, not in every message');
  assert.match(R.artifactGuideText(existing), /my-custom-review: fallback \(this skill's own artifact guide takes priority\)/);
  assert.match(R.artifactGuideText(future), /brand-new-task: fallback/);
  assert.match(R.artifactGuideText(future), /Normally give its result in chat or the requested file/);
  assert.match(R.artifactGuideText(future), /do not infer a specialized workflow/);
  assert.doesNotMatch(R.skillIndexForPrompt([], 'vault'), /Marginalia artifact guides/);
});

test('qualified names resolve and the instructions never disclose skills absent from the enabled list', () => {
  const prompt = R.skillIndexForPrompt([skill('research-evidence:evidence-gap')], 'fullComputer');
  assert.doesNotMatch(prompt, /so-what-coach|team-journal|### manager/);
  assert.match(R.artifactGuideText(skill('research-evidence:evidence-gap')), /research-evidence:evidence-gap: sources/);
  const advice = R.artifactGuideText(skill('clear-eyed-advice'));
  assert.match(advice, /options-brief/);
  assert.doesNotMatch(advice, /Artifact: decision-record/);
});

test('native guide contracts produce validated previews and generic review fields retain application checks', () => {
  const examples = {
    frame: { purpose: 'Prepare a brief', definition_of_done: 'Draft ready for review' },
    state: { stage: 'test', next_action: 'Check the source' },
    actions: { items: [{ text: 'Check the source', source: 'User request' }] },
    decision: { question: 'Proceed?', state: 'open', authority: { decision_owner: 'User' } },
    evidence: { question: 'What changed?', claims: [{ claim: 'Review changed', basis_classes: ['user_context'], verification_status: 'user_asserted', source_refs: ['User account'], confidence: { level: 'low', rationale: 'Not independently checked' } }] },
    coach: { event: 'Review changed', question: 'Why does it matter?' },
    email: { coverage: { searched: 'Saved folder', read: 'No readable messages', complete: false, gaps: ['Unreadable files'] } },
    morning: { level: 'individual_contributor', for: 'Team lead', date: '2026-10-05', say_first: ['Review is blocked'] },
    manager: { person: 'Alex', period: 'October', notes: [] },
    review: { case: 'A', items: [{ id: '1', reviewer: 'Legal', source: 'review.docx', location: 'para 1', request: 'Clarify', author_decision: 'Accepted', rationale: 'Matches the source', status: 'Resolved' }], application_checks: [{ id: '1', applied: 'Yes', verified: 'Not checked', evidence: 'Edited paragraph' }] },
  };
  for (const [family, data] of Object.entries(examples)) {
    const out = R.buildVersion({ value: { artifact: G.families[family].type, data, basis: { read: ['Test fixture'] } } });
    assert.equal(out.ok, true, family);
    assert.equal(out.version.problem, undefined, family);
    if (family === 'review') assert.match(out.version.html, /Not checked/);
  }
});
