import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.skillRegistry.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/services/skillRegistry.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const { discoverSkills, isMarginaliaNativeFormatSkill, skillKeyFor } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
});

async function addSkill(root, folder, frontmatter) {
  const dir = path.join(root, folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), `---\n${frontmatter}\n---\n\nInstructions.\n`, 'utf8');
}

test('skills deduplicate and ignore by normalized frontmatter description', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-skills-'));
  try {
    await addSkill(root, 'first', 'name: First\ndescription: Review organization policy');
    await addSkill(root, 'duplicate', 'name: Duplicate\ndescription: >-\n  review   ORGANIZATION\n  policy');

    const key = skillKeyFor('Review organization policy', path.join(root, 'first', 'SKILL.md'));
    const discovered = (await discoverSkills([root])).filter((skill) => skill.sourceFolder === root);
    assert.equal(discovered.length, 1);
    assert.equal(discovered[0].key, key);

    const ignored = (await discoverSkills([root], [key])).filter((skill) => skill.sourceFolder === root);
    assert.equal(ignored.length, 0, 'ignoring one description must ignore every duplicate carrying that description');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('skills without descriptions stay distinct by path', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-skills-no-description-'));
  try {
    await addSkill(root, 'first', 'name: First');
    await addSkill(root, 'second', 'name: Second');
    const discovered = (await discoverSkills([root])).filter((skill) => skill.sourceFolder === root);
    assert.equal(discovered.length, 2);
    assert.notEqual(discovered[0].key, discovered[1].key);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Marginalia-native document format skills are never exposed to the agent', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-format-skills-'));
  try {
    await addSkill(root, 'pptx', 'name: pptx\ndescription: Build PowerPoint files');
    await addSkill(root, 'pdf', 'name: plugin-name:pdf\ndescription: Work with PDF files');
    await addSkill(root, 'writing', 'name: writing\ndescription: Improve prose');
    const discovered = (await discoverSkills([root])).filter((skill) => skill.sourceFolder === root);
    assert.deepEqual(discovered.map((skill) => skill.name), ['writing']);
    assert.equal(isMarginaliaNativeFormatSkill('DOCX'), true);
    assert.equal(isMarginaliaNativeFormatSkill('spreadsheets:xlsx'), true);
    assert.equal(isMarginaliaNativeFormatSkill('documents'), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
