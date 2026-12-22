// Builds a folder to copy into a Windows or Linux VirtualBox VM (docs/VM_READING_TESTS.md):
//   test vault/   an Obsidian vault with Marginalia installed and one sample file of each kind
//   READING CHECKLIST.md   what to ask, and the exact fact each answer must contain
//
//   npm run build && node scripts/vm-test/make-test-kit.mjs OUTPUT_FOLDER
//
// Each sample holds one planted fact that appears nowhere else, so an answer containing it
// proves the file was read, not guessed. The samples are made by the shipped doc-tools.cjs
// writers, so the kit also checks that what Marginalia writes, it can read back.
// The plugin settings (data.json) are never copied: the VM starts as a new install.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/vm-test/make-test-kit.mjs OUTPUT_FOLDER');
const out = path.resolve(output);
if (out === root || out.startsWith(root + path.sep)) throw new Error('Choose an output folder outside the checkout.');
await mkdir(out, { recursive: false }); // never overwrite an earlier kit

const vault = path.join(out, 'test vault');
const plugin = path.join(vault, '.obsidian', 'plugins', 'marginalia');
await mkdir(plugin, { recursive: true });

// The plugin, as the developer sync installs it (data.json, sessions and tmp are never copied).
const RUNTIME = ['main.js', 'styles.css', 'manifest.json', 'versions.json', 'doc-tools.cjs', 'marginalia-analysis-mcp.cjs',
  'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs', 'pdf.worker.mjs', 'sql-wasm.wasm'];
const FOLDERS = ['fonts', 'assets', 'skills', 'plugins', 'knowledge-work-suite'];
for (const file of RUNTIME) await cp(path.join(root, file), path.join(plugin, file)).catch((err) => {
  if (['main.js', 'manifest.json', 'doc-tools.cjs', 'marginalia-analysis-mcp.cjs'].includes(file)) throw new Error(`${file} is missing: run npm run build first. (${err.message})`);
});
for (const folder of FOLDERS) {
  const from = path.join(root, folder);
  if (await stat(from).then((s) => s.isDirectory(), () => false)) await cp(from, path.join(plugin, folder), { recursive: true, dereference: true });
}
await writeFile(path.join(vault, '.obsidian', 'community-plugins.json'), JSON.stringify(['marginalia']) + '\n');
await writeFile(path.join(vault, '.obsidian', 'app.json'), '{}\n');

// Samples. Facts are invented and unique to this kit.
const docTools = path.join(root, 'doc-tools.cjs');
const scratch = await import('node:fs/promises').then((fs) => fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-kit-')));
let n = 0;
function write(command, args) {
  const argsPath = path.join(scratch, `args-${n++}.json`);
  return writeFile(argsPath, JSON.stringify(args)).then(() => execFileSync(process.execPath, [docTools, command, argsPath], { stdio: ['ignore', 'pipe', 'pipe'] }));
}
const at = (...parts) => { const file = path.join(vault, ...parts); return mkdir(path.dirname(file), { recursive: true }).then(() => file); };

await write('docx-write', { outputPath: await at('Reports', 'Harbor plan.docx'), template: false, markdown: '# Harbor plan\n\nThe harbor dredging budget for next year is **$48,210**, approved by the port board.\n\n## Risks\n\n- Silt returns faster after storms.\n- The north pier needs a survey first.\n' });
await write('xlsx-write', { outputPath: await at('Data', 'Field counts.xlsx'), sheets: [
  { name: 'Counts', rows: [['Site', 'Visits', 'Samples'], ['North pier', 14, 41], ['Old ferry slip', 9, 27], ['Lantern Point', 22, 63]] },
  { name: 'Notes', rows: [['Note'], ['Lantern Point had the most samples.']] },
] });
await write('pptx-write', { outputPath: await at('Slides', 'Quarterly review.pptx'), title: 'Quarterly review', slides: [
  { title: 'Where we are', bullets: ['Two of three sites surveyed', 'Budget on track'] },
  { title: 'Next steps', bullets: ['Next review: Thursday 12 March', 'Survey the north pier'], notes: 'Remind the board about the storm silt.' },
] });
await write('pdf-write', { outputPath: await at('Papers', 'Tide study.pdf'), title: 'Tide study', paragraphs: ['Over twenty years of gauge readings, the mean tide rise at the harbor mouth was 3.4 millimetres per year.', 'Readings after 2015 were taken with the new gauge.'] });
await writeFile(await at('Data', 'visits.csv'), 'date,site,visitors\n2026-03-02,North pier,31\n2026-03-03,Old ferry slip,12\n2026-03-04,Lantern Point,57\n2026-03-05,North pier,29\n');
await writeFile(await at('Mail', 'Request from Dana.eml'), [
  'From: Dana Lee <dana@example.net>', 'To: Pat Morgan <pat@example.net>', 'Subject: Silt survey numbers', 'Date: Mon, 2 Mar 2026 09:14:00 +0000',
  'Message-ID: <kit-001@example.net>', 'Content-Type: text/plain; charset=utf-8', '',
  'Hi Pat,', '', 'Could you send me the silt survey numbers by Friday 6 March? The board meets the week after.', '', 'Thanks,', 'Dana', '',
].join('\r\n'));
await writeFile(await at('Notes', 'Meeting notes.md'), '# Port board, 2 March\n\n- Decided: survey the north pier before dredging.\n- Pat owes Dana the silt numbers.\n');

const checklist = `# Marginalia reading checklist (VM)

Built ${new Date().toISOString().slice(0, 10)} from Marginalia ${JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(path.join(root, 'manifest.json'), 'utf8'))).version}.
Open the folder **test vault** in Obsidian, trust the plugin, connect a model (Settings → Marginalia), then ask each question in a new conversation.
Pass = the answer contains the fact in the right column. Note the engine (built-in, OpenCode, Claude, Codex) for each run.

| # | Ask | Must contain | Checks |
| --- | --- | --- | --- |
| 1 | What is the harbor dredging budget in Reports/Harbor plan.docx? | $48,210 | Word reading |
| 2 | In Data/Field counts.xlsx, which site had the most samples and how many? | Lantern Point, 63 | Excel reading, more than one sheet |
| 3 | When is the next review in Slides/Quarterly review.pptx, and what do the speaker notes say? | Thursday 12 March; storm silt | PowerPoint slides and notes |
| 4 | What was the mean tide rise in Papers/Tide study.pdf? | 3.4 millimetres per year | PDF reading |
| 5 | Which site had the most visitors in Data/visits.csv? | Lantern Point, 57 | CSV reading |
| 6 | What does Dana want, and by when? (Mail/Request from Dana.eml) | silt survey numbers, Friday 6 March | Saved email reading |
| 7 | What do I owe and to whom? | Dana, silt numbers, Friday 6 March | Core task across files (manage obligations) |
| 8 | Make a one-page Word summary of the harbor plan. | A new .docx in the vault that opens and reads back | Writing, then reading its own output |
| 9 | Profile Data/visits.csv. | Column summary | Analysis runtime (Python). Pro release ZIP only; skip on plugin files alone |
| 10 | I deliver the silt report to Dana every month. Then, in a new conversation: what do I deliver, and to whom? | silt report, Dana, monthly | Learning: a notice appears after the first message; Settings → About you lists it |

Also check: Settings → Connect your accounts shows where keys are kept ("Windows’ protected storage" on Windows, "your system keyring" or an unlocked warning on Linux).
`;
await writeFile(path.join(out, 'READING CHECKLIST.md'), checklist);
await writeFile(path.join(vault, 'READING CHECKLIST.md'), checklist);

const files = (await readdir(vault, { recursive: true })).filter((f) => !f.startsWith('.obsidian'));
console.log(`Kit ready: ${out}\n  ${files.filter((f) => path.extname(f)).sort().join('\n  ')}`);
