import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.docTools.formats.test.cjs');
// pdf-write needs its Roboto font files as real sibling files, same as
// pdf-read needs pdf.worker.mjs (see docTools.ts/esbuild.config.mjs) —
// copied directly here so this test doesn't depend on a prior `npm run
// build` having already produced them next to this bundle's own location.
const workerPath = path.resolve('pdf.worker.mjs');
const fontsDir = path.resolve('fonts/Roboto');

await esbuild.build({
  entryPoints: [path.resolve('src/docTools/docTools.ts')],
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: bundlePath,
});
// The committed worker is the transfer-safe build (scripts/transfer-safe.mjs); keep it.
if (!existsSync(workerPath)) copyFileSync(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'), workerPath);
mkdirSync(fontsDir, { recursive: true });
for (const file of ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Italic.ttf', 'Roboto-MediumItalic.ttf']) {
  copyFileSync(path.resolve('node_modules/pdfmake/fonts/Roboto', file), path.join(fontsDir, file));
}

test.after(async () => {
  await rm(bundlePath, { force: true });
});

/** doc-tools.cjs exits 1 on a handled `{ok: false, error}` failure (see fail() in docTools.ts) — execFileSync throws on any non-zero exit, but still attaches the child's stdout to the thrown error, so the error-path tests need that stdout too, not just the success path. */
async function run(subcommand, args, dir) {
  const argsPath = path.join(dir, `${subcommand}-${Math.random().toString(36).slice(2)}-args.json`);
  await writeFile(argsPath, JSON.stringify(args), 'utf8');
  try {
    const stdout = execFileSync('node', [bundlePath, subcommand, argsPath], { encoding: 'utf8' });
    return JSON.parse(stdout.trim().split('\n').at(-1));
  } catch (err) {
    const stdout = err.stdout;
    if (!stdout) throw err;
    return JSON.parse(stdout.trim().split('\n').at(-1));
  }
}

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-doctools-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('pdf-write -> pdf-read round trip preserves title and paragraph text', async () => {
  await withTempDir(async (dir) => {
    const pdfPath = path.join(dir, 'out.pdf');
    const writeResult = await run('pdf-write', { outputPath: pdfPath, title: 'Round Trip Title', paragraphs: ['First paragraph.', 'Second paragraph.'] }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('pdf-read', { inputPath: pdfPath }, dir);
    assert.equal(readResult.ok, true);
    assert.equal(readResult.pageCount, 1);
    assert.match(readResult.text, /Round Trip Title/);
    assert.match(readResult.text, /First paragraph\./);
    assert.match(readResult.text, /Second paragraph\./);
  });
});

test('yaml-write -> yaml-read round trip preserves nested structure', async () => {
  await withTempDir(async (dir) => {
    const yamlPath = path.join(dir, 'out.yaml');
    const data = { name: 'Marginalia', tags: ['a', 'b'], count: 3, nested: { ok: true } };
    const writeResult = await run('yaml-write', { outputPath: yamlPath, data }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('yaml-read', { inputPath: yamlPath }, dir);
    assert.equal(readResult.ok, true);
    assert.deepEqual(readResult.data, data);
  });
});

test('csv-write -> csv-read round trip handles quoted commas and quotes', async () => {
  await withTempDir(async (dir) => {
    const csvPath = path.join(dir, 'out.csv');
    const rows = [
      ['name', 'note'],
      ['Jane, PhD', 'says "hi"'],
      ['Bob', 'normal'],
    ];
    const writeResult = await run('csv-write', { outputPath: csvPath, rows }, dir);
    assert.equal(writeResult.ok, true);

    const readResult = await run('csv-read', { inputPath: csvPath }, dir);
    assert.equal(readResult.ok, true);
    assert.deepEqual(readResult.rows, rows);
  });
});

test('csv-write with a .tsv path uses tab as the delimiter', async () => {
  await withTempDir(async (dir) => {
    const tsvPath = path.join(dir, 'out.tsv');
    const rows = [
      ['a', 'b'],
      ['1', '2'],
    ];
    await run('csv-write', { outputPath: tsvPath, rows }, dir);
    const raw = await readFile(tsvPath, 'utf8');
    assert.ok(raw.includes('a\tb'));

    const readResult = await run('csv-read', { inputPath: tsvPath }, dir);
    assert.deepEqual(readResult.rows, rows);
  });
});

test('ics-write -> ics-read round trip preserves event fields', async () => {
  await withTempDir(async (dir) => {
    const icsPath = path.join(dir, 'out.ics');
    const writeResult = await run(
      'ics-write',
      {
        outputPath: icsPath,
        title: 'Marginalia Test Meeting',
        description: 'Discuss the file-handling layer',
        location: 'Zoom',
        start: '2026-10-01T15:00:00.000Z',
        end: '2026-10-01T15:30:00.000Z',
      },
      dir,
    );
    assert.equal(writeResult.ok, true);

    const readResult = await run('ics-read', { inputPath: icsPath }, dir);
    assert.equal(readResult.ok, true);
    assert.equal(readResult.eventCount, 1);
    const event = readResult.events[0];
    assert.equal(event.summary, 'Marginalia Test Meeting');
    assert.equal(event.description, 'Discuss the file-handling layer');
    assert.equal(event.location, 'Zoom');
    assert.equal(event.start, '2026-10-01T15:00:00.000Z');
    assert.equal(event.end, '2026-10-01T15:30:00.000Z');
  });
});

test('ics-write rejects an invalid start date instead of writing a broken file', async () => {
  await withTempDir(async (dir) => {
    const result = await run('ics-write', { outputPath: path.join(dir, 'bad.ics'), start: 'not-a-date' }, dir);
    assert.equal(result.ok, false);
    assert.match(result.error, /not a valid date/);
  });
});

test('vcf-write -> vcf-read round trip handles multiple contacts and escaped commas', async () => {
  await withTempDir(async (dir) => {
    const vcfPath = path.join(dir, 'out.vcf');
    const writeResult = await run(
      'vcf-write',
      {
        outputPath: vcfPath,
        contacts: [
          { fn: 'Jane Doe', email: 'jane@example.com', phone: '555-1234', org: 'Acme, Inc', title: 'Engineer' },
          { fn: 'Bob Smith', email: 'bob@example.com' },
        ],
      },
      dir,
    );
    assert.equal(writeResult.ok, true);
    assert.equal(writeResult.contactCount, 2);

    const readResult = await run('vcf-read', { inputPath: vcfPath }, dir);
    assert.equal(readResult.ok, true);
    assert.equal(readResult.contactCount, 2);
    assert.equal(readResult.contacts[0].fn, 'Jane Doe');
    assert.deepEqual(readResult.contacts[0].emails, ['jane@example.com']);
    assert.deepEqual(readResult.contacts[0].phones, ['555-1234']);
    assert.equal(readResult.contacts[0].org, 'Acme, Inc');
    assert.equal(readResult.contacts[1].fn, 'Bob Smith');
    assert.equal(readResult.contacts[1].org, null);
  });
});

test('vcf-write requires every contact to have fn', async () => {
  await withTempDir(async (dir) => {
    const result = await run('vcf-write', { outputPath: path.join(dir, 'bad.vcf'), contacts: [{ email: 'no-name@example.com' }] }, dir);
    assert.equal(result.ok, false);
    assert.match(result.error, /requires "fn"/);
  });
});

test('ipynb-write -> ipynb-read round trip preserves cell type and source', async () => {
  await withTempDir(async (dir) => {
    const ipynbPath = path.join(dir, 'out.ipynb');
    const writeResult = await run(
      'ipynb-write',
      {
        outputPath: ipynbPath,
        cells: [
          { type: 'markdown', source: '# Title\nSome text.' },
          { type: 'code', source: "print('hello')\nx = 1 + 1" },
        ],
      },
      dir,
    );
    assert.equal(writeResult.ok, true);

    const readResult = await run('ipynb-read', { inputPath: ipynbPath }, dir);
    assert.equal(readResult.ok, true);
    assert.equal(readResult.cellCount, 2);
    assert.equal(readResult.cells[0].type, 'markdown');
    assert.equal(readResult.cells[0].source, '# Title\nSome text.');
    assert.equal(readResult.cells[1].type, 'code');
    assert.equal(readResult.cells[1].source, "print('hello')\nx = 1 + 1");

    // Written notebook must be valid nbformat — outputs/execution_count
    // present and empty/null (a code cell this tool wrote was never run).
    const rawNotebook = JSON.parse(await readFile(ipynbPath, 'utf8'));
    assert.equal(rawNotebook.nbformat, 4);
    assert.equal(rawNotebook.cells[1].execution_count, null);
    assert.deepEqual(rawNotebook.cells[1].outputs, []);
  });
});

test('eml-write -> eml-read round trip preserves headers and body, and draft sets X-Unsent', async () => {
  await withTempDir(async (dir) => {
    const emlPath = path.join(dir, 'out.eml');
    const writeResult = await run(
      'eml-write',
      {
        outputPath: emlPath,
        from: { name: 'Jane Doe', email: 'jane@example.com' },
        to: [{ name: 'Bob Smith', email: 'bob@example.com' }],
        cc: [{ email: 'cc@example.com' }],
        subject: 'Marginalia eml test',
        text: 'Hello Bob,\nThis is a plain text test.',
        html: '<p>Hello Bob,</p><p>HTML body.</p>',
        draft: true,
      },
      dir,
    );
    assert.equal(writeResult.ok, true);

    const raw = await readFile(emlPath, 'utf8');
    assert.match(raw, /X-Unsent:\s*1/);
    // RFC 5322 requires CRLF line endings unconditionally — mimetext's
    // own output depends on the host OS's os.EOL internally (\n on
    // macOS/Linux, \r\n on Windows), which emlWrite() normalizes away.
    // A lone (non-CRLF) LF anywhere means that normalization regressed.
    assert.ok(!/(?<!\r)\n/.test(raw), 'eml output must use CRLF line endings on every platform, not host-OS-dependent line endings');

    const readResult = await run('eml-read', { inputPath: emlPath }, dir);
    assert.equal(readResult.ok, true);
    assert.equal(readResult.from, 'Jane Doe <jane@example.com>');
    assert.deepEqual(readResult.to, ['Bob Smith <bob@example.com>']);
    assert.deepEqual(readResult.cc, ['cc@example.com']);
    assert.equal(readResult.subject, 'Marginalia eml test');
    assert.match(readResult.text, /This is a plain text test\./);
    assert.match(readResult.html, /HTML body\./);
    assert.deepEqual(readResult.attachments, []);
  });
});

test('eml-write requires at least a text or html body', async () => {
  await withTempDir(async (dir) => {
    const result = await run(
      'eml-write',
      { outputPath: path.join(dir, 'bad.eml'), from: { email: 'a@example.com' }, to: [{ email: 'b@example.com' }], subject: 'no body' },
      dir,
    );
    assert.equal(result.ok, false);
    assert.match(result.error, /requires "text" and\/or "html"/);
  });
});
