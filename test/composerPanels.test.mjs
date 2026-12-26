import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { rm, mkdtemp, mkdir, writeFile, symlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Scheduled jobs, plugin › skill grouping and "skills that connect", without Obsidian.
const bundle = path.join(tmpdir(), `marginalia-composer-panels-${process.pid}.cjs`);
const obsidianStub = {
  name: 'obsidian-stub',
  setup(build) {
    build.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'class Modal { constructor(app) { this.app = app; } } class TFile {} class TFolder {} module.exports = { Modal, TFile, TFolder, Notice: class {}, Setting: class {}, setIcon() {} };',
      loader: 'js',
    }));
  },
};
await esbuild.build({
  stdin: {
    contents: [
      "export * from './src/services/scheduledJobs';",
      "export { groupSkillsByPlugin, pluginSkillMembership } from './src/ui/pluginsModal';",
      "export { cleanProjectName } from './src/services/projects';",
    ].join('\n'),
    resolveDir: path.resolve('.'),
    loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent',
  external: ['electron'], plugins: [obsidianStub],
});
const m = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));

const job = (over = {}) => ({ id: 'j', name: 'Catch-up', prompt: 'Catch me up', frequency: 'daily', time: '08:00', enabled: true, createdAt: new Date(2026, 9, 1, 0, 0).getTime(), ...over });

test('a daily job is due once its time passes, and not again until the next day', () => {
  const before = new Date(2026, 9, 20, 7, 59);
  const after = new Date(2026, 9, 20, 8, 1);
  assert.equal(m.isJobDue(job({ lastRunAt: new Date(2026, 9, 19, 8, 0).getTime() }), before), false);
  assert.equal(m.isJobDue(job({ lastRunAt: new Date(2026, 9, 19, 8, 0).getTime() }), after), true);
  assert.equal(m.isJobDue(job({ lastRunAt: after.getTime() }), new Date(2026, 9, 20, 23, 0)), false);
});

test('missed runs collapse into one, and a new job never fires for a time already past', () => {
  const now = new Date(2026, 9, 24, 12, 0);
  assert.equal(m.isJobDue(job({ lastRunAt: new Date(2026, 9, 18, 8, 0).getTime() }), now), true);
  assert.equal(m.isJobDue(job({ createdAt: new Date(2026, 9, 24, 9, 0).getTime() }), now), false);
});

test('weekday and weekly jobs skip the other days; paused or empty jobs never run', () => {
  const saturday = new Date(2026, 9, 24, 9, 0); // 24 Oct 2026 is a Saturday
  const friday8 = new Date(2026, 9, 23, 8, 0);
  assert.equal(m.lastScheduledAt(job({ frequency: 'weekdays' }), saturday).getTime(), friday8.getTime());
  assert.equal(m.nextScheduledAt(job({ frequency: 'weekdays' }), saturday).getDay(), 1);
  assert.equal(m.nextScheduledAt(job({ frequency: 'weekly', weekday: 3 }), saturday).getDay(), 3);
  assert.equal(m.isJobDue(job({ enabled: false }), saturday), false);
  assert.equal(m.isJobDue(job({ prompt: '  ' }), saturday), false);
  assert.equal(m.parseJobTime('24:00'), null);
  assert.equal(m.describeSchedule({ frequency: 'weekly', time: '09:30', weekday: 1 }), 'Every Monday at 09:30');
});

test('a computer task starts only its named due job', () => {
  const now = new Date(2026, 9, 20, 8, 1);
  const jobs = [job({ id: 'other', systemSchedule: true }), job({ id: 'target', systemSchedule: true })];
  assert.equal(m.dueSystemJob(jobs, 'target', now)?.id, 'target');
  assert.equal(m.dueSystemJob(jobs, 'missing', now), null);
  assert.equal(m.dueSystemJob([job({ id: 'target' })], 'target', now), null);
  assert.equal(m.dueSystemJob([job({ id: 'target', systemSchedule: true, enabled: false })], 'target', now), null);
});

test('skills group under the plugin whose folder holds them; the rest are "Your own skills"', () => {
  const plugins = [{ name: 'productivity', description: 'Plan work', root: '/p/productivity', skillFolder: '/p/productivity/skills' }];
  const skills = [
    { name: 'plan-work', description: 'Plan the day', path: '/p/productivity/skills/plan-work/SKILL.md', sourceFolder: '/p/productivity/skills' },
    { name: 'mine', description: 'Mine', path: '/home/me/skills/mine/SKILL.md', sourceFolder: '/home/me/skills' },
    { name: 'sibling', description: 'Not inside', path: '/p/productivity-extra/skills/x/SKILL.md', sourceFolder: '/p/productivity-extra/skills' },
  ];
  const groups = m.groupSkillsByPlugin(plugins, skills);
  assert.deepEqual(groups.map((g) => [g.name, g.skills.map((s) => s.name)]), [
    ['productivity', ['plan-work']],
    ['Your own skills', ['mine', 'sibling']],
  ]);
});

test('project names become safe folder names', () => {
  assert.equal(m.cleanProjectName('  Q3: report / draft  '), 'Q3 report draft');
  assert.equal(m.cleanProjectName('..hidden'), 'hidden');
});


test('plugin membership follows linked folders and enabled copies selected from another release', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'plugin-membership-'));
  try {
    const root = path.join(dir, 'release', 'knowledge-work');
    await mkdir(path.join(root, 'skills', 'frame-work'), { recursive: true });
    await mkdir(path.join(root, 'skills', 'disabled'), { recursive: true });
    await writeFile(path.join(root, 'skills', 'frame-work', 'SKILL.md'), '---\nname: frame-work\ndescription: Frame the work.\n---\nInstructions');
    await writeFile(path.join(root, 'skills', 'disabled', 'SKILL.md'), '---\nname: disabled\ndescription: Disabled skill.\n---\nInstructions');
    const link = path.join(dir, 'installed');
    await symlink(root, link);
    const plugins = [{ name: 'knowledge-work', description: 'Work', root: link, skillFolder: path.join(link, 'skills') }];
    const skills = [
      { name: 'frame-work', key: 'description:frame the work.', path: path.join(dir, 'newer-copy', 'frame-work', 'SKILL.md'), sourceFolder: path.join(dir, 'newer-copy') },
      { name: 'own', key: 'description:own', path: path.join(dir, 'own', 'SKILL.md'), sourceFolder: dir },
    ];
    assert.equal(m.groupSkillsByPlugin(plugins, skills)[0].skills.length, 0, 'path-only grouping reproduces the missing skills');
    const groups = m.groupSkillsByPlugin(await m.pluginSkillMembership(plugins), skills);
    assert.deepEqual(groups.map(g => [g.name, g.skills.map(s => s.name)]), [['knowledge-work', ['frame-work']], ['Your own skills', ['own']]]);
    assert.equal(groups[0].skills[0], skills[0], 'Use retains the enabled winning copy');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
