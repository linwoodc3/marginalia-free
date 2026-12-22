// The same enabled/disabled discovery and guide routing used by the live prompt.
// node scripts/audit-skill-artifact-guides.mjs --plugin-dir /path/to/plugin [--output /path/to/audit.json]
import esbuild from 'esbuild';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const value = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const pluginDir = value('--plugin-dir') || root;
const output = value('--output');
const markdown = value('--markdown');
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-skill-guides-'));
try {
  const entry = path.join(dir, 'entry.ts');
  await writeFile(entry, ['skillRegistry', 'skillArtifactGuides', 'agentCapabilityRegistry'].map((name) => `export * from ${JSON.stringify(path.join(root, 'src/services', name + '.ts'))};`).join('\n') + `\nimport ${JSON.stringify(path.join(root, 'src/services/artifactPreview.ts'))};`);
  const bundle = path.join(dir, 'entry.cjs');
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.txt': 'text', '.ttf': 'base64' }, logLevel: 'silent' });
  const R = createRequire(import.meta.url)(bundle);
  let settings = {};
  try { settings = JSON.parse(await readFile(path.join(pluginDir, 'data.json'), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const capabilities = await R.discoverInstalledAgentCapabilities(homedir(), settings.agentPluginFolders || [], settings.ignoredAgentPluginKeys || []);
  const skills = (await R.resolveSkillAccess(R.skillSourcesFor(pluginDir, capabilities, settings.skillFolders || []), settings.ignoredSkillKeys || [])).skills;
  const rows = skills.map((skill) => {
    const guide = R.artifactGuideForSkill(skill);
    return { skill: skill.name, source: guide.existing ? 'existing skill guide + delivery fallback' : guide.fallback ? 'generic fallback' : 'Marginalia guide', family: guide.family, artifact: guide.type, form: guide.form, fields: guide.fields, gallery: guide.gallery };
  }).sort((a, b) => a.skill.localeCompare(b.skill));
  const report = { skills: rows.length, existing: rows.filter((r) => r.source.startsWith('existing')).length, added: rows.filter((r) => r.source === 'Marginalia guide').length, fallback: rows.filter((r) => r.family === 'fallback').length, rows };
  if (!skills.length) throw new Error('No skills discovered; this is not a passing coverage audit. Supply --plugin-dir for the installed Marginalia plugin.');
  if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  if (markdown) {
    const cell = (text) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    await writeFile(markdown, '# Skill artifact coverage\n\n' +
      `Audited ${new Date().toISOString().slice(0, 10)} using Marginalia’s installed-plugin discovery and enabled skill settings. ${report.skills} enabled skills: ${report.existing} already reference an artifact guide; ${report.added} receive a mapped Marginalia guide; ${report.fallback} use the generic fallback. This snapshot is not a guarantee that future installations contain the same skills.\n\n` +
      'Guides are attached at runtime, without editing installed third-party SKILL.md files. Existing guides take priority. Each mapped guide includes a delivery contract and gallery references; a guide does not require a preview. New custom skills automatically receive a bounded fallback. Native-format skills (docx, xlsx, pptx, pdf) remain excluded from external discovery because bundled doc-tools owns their delivery.\n\n' +
      'Run `node scripts/audit-skill-artifact-guides.mjs --plugin-dir /path/to/plugin --output /tmp/coverage.json --markdown docs/report-design/skill-artifact-coverage.md` to refresh this snapshot. Open `npm run catalogue` → Skill artifact guides for the rendered contracts and gallery links.\n\n' +
      '| Skill | Guide source | Delivery family | Artifact |\n| --- | --- | --- | --- |\n' + rows.map((r) => `| ${cell(r.skill)} | ${cell(r.source)} | ${cell(r.family)} | ${cell(r.artifact)} |`).join('\n') + '\n');
  }
  console.log(JSON.stringify({ skills: report.skills, existing: report.existing, added: report.added, fallback: report.fallback, fallbackSkills: rows.filter((r) => r.family === 'fallback').map((r) => r.skill), ...(output ? { output } : {}) }));
} finally { await rm(dir, { recursive: true, force: true }); }
