import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import PostalMime from 'postal-mime';

// Drafted and suggested messages open in the person's own email app, whatever it is, with no setup; nothing is ever sent.
const dir = await mkdtemp(path.join(tmpdir(), 'mail-launch-'));
await esbuild.build({ entryPoints: [path.resolve('src/services/mailLaunch.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'm.cjs'), logLevel: 'silent' });
const M = createRequire(import.meta.url)(path.join(dir, 'm.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const deps = (platform, openPathError = '') => {
  const calls = { external: [], files: {} };
  return { calls, deps: { platform, openExternal: (u) => { calls.external.push(u); }, openPath: async () => openPathError, writeTemp: async (name, contents) => { calls.files[name] = contents; return `/tmp/${name}`; } } };
};

test('a mailto link keeps paragraphs, accents and the address, and drops anything that is not an address', () => {
  const url = M.mailtoUrl({ to: 'dana@example.org, not an address', subject: 'Résumé\nBcc: x', body: 'Hi Dana,\n\nThanks & regards' });
  assert.equal(url.split('?')[0], 'mailto:dana%40example.org');
  assert.match(url, /subject=R%C3%A9sum%C3%A9%20Bcc%3A%20x/);
  assert.match(url, /body=Hi%20Dana%2C%0D%0A%0D%0AThanks%20%26%20regards$/);
});

test('macOS and Linux always use the default email app through mailto, even for long messages', async () => {
  const { calls, deps: d } = deps('darwin');
  const r = await M.launchMailDraft({ to: 'a@b.org', subject: 'S', body: 'x'.repeat(5000) }, d);
  assert.equal(r.how, 'mailto');
  assert.equal(calls.external.length, 1);
  assert.match(r.note, /Nothing is sent until you press Send/);
});

test('on Windows a long message opens as an unsent Outlook draft with the whole text and the address', async () => {
  const { calls, deps: d } = deps('win32');
  const short = await M.launchMailDraft({ to: 'a@b.org', subject: 'Short', body: 'Hello' }, d);
  assert.equal(short.how, 'mailto');
  const long = await M.launchMailDraft({ to: 'a@b.org', subject: 'Follow-up: budget', body: 'Line\n'.repeat(600) }, d);
  assert.equal(long.how, 'draft-file');
  const eml = calls.files['Follow-up budget.eml'];
  assert.match(eml, /X-Unsent: 1/);
  assert.match(eml, /^To: a@b\.org\r$/m);
  const parsed = await PostalMime.parse(eml);
  assert.equal(parsed.text.split('Line').length - 1, 600, 'no words lost');
});

test('if no app opens the draft file, the link is used instead and the note says how to recover', async () => {
  const { calls, deps: d } = deps('win32', 'No application is associated');
  const r = await M.launchMailDraft({ subject: 'S', body: 'y'.repeat(3000) }, d);
  assert.equal(r.how, 'mailto');
  assert.equal(calls.external.length, 1);
  assert.match(r.note, /use Copy/);
});

// A chat reply that drafts an email gets "Open in email"; the person proceeds by clicking it.
test('finds the email a chat reply drafted', () => {
  const reply = 'Here\'s a draft follow-up to Ana. I haven\'t sent it.\n\n---\n\n**Subject:** Q3 budget brief: could you turn it into a one-page team guide?\n\nHi Ana,\n\nYour Q3 budget brief went **really** well.\n\nThanks,\n[Your name]\n\n---\n\nWant me to change anything?';
  const d = M.emailDraftIn(reply);
  assert.equal(d.subject, 'Q3 budget brief: could you turn it into a one-page team guide?');
  assert.equal(d.to, '');
  assert.match(d.body, /^Hi Ana,\n\nYour Q3 budget brief went really well\.\n\nThanks,\n\[Your name\]\n?$/);
  assert.doesNotMatch(d.body, /Want me to change/);
  assert.equal(M.emailDraftIn('To: ana@example.com\nSubject: Hi\n\nShort note.').to, 'ana@example.com');
  assert.equal(M.emailDraftIn('The subject: budgets. Nothing to send here.'), null);
  assert.equal(M.emailDraftIn('Subject: Empty'), null);
});

for (const platform of ['darwin','win32','linux']) test(`${platform}: formatted body opens a draft file in the default app`,async()=>{
 const {calls,deps:d}=deps(platform);
 const html='<h1>Review</h1><p><strong>Delivered</strong> <a href="https://example.org">evidence</a></p><ul><li>First</li></ul><table><tr><td>42</td></tr></table>';
 const result=await M.launchMailDraft({subject:'Review',body:'Delivered evidence. First. 42',html},d);
 assert.equal(result.how,'draft-file');assert.equal(calls.external.length,0);
 const mime=Object.values(calls.files)[0];assert.match(mime,/X-Unsent: 1/);
 const parsed=await PostalMime.parse(mime);
 assert.equal(parsed.html,html);assert.equal(parsed.attachments.length,0);
 assert.equal(parsed.text,'Delivered evidence. First. 42');
});
test('formatted draft fallback explicitly reports loss of formatting',async()=>{
 const {deps:d}=deps('darwin','No app');
 const result=await M.launchMailDraft({subject:'Review',body:'Hello',html:'<b>Hello</b>'},d);
 assert.equal(result.how,'mailto');assert.match(result.note,/formatting may be lost/);
});

for (const platform of ['darwin','win32','linux']) test(`${platform}: Open in email explicitly uses mailto without creating draft files`,async()=>{
 const {calls,deps:d}=deps(platform);
 const body='Résumé & review\n\n'+('Long content '.repeat(300));
 const result=await M.launchMailDraft({transport:'mailto',to:'dana@example.org',subject:'Review',body,html:'<b>Ignored for mailto</b>'},d);
 assert.equal(result.how,'mailto');assert.deepEqual(calls.files,{});assert.equal(calls.external.length,1);
 const url=new URL(calls.external[0]);assert.equal(url.protocol,'mailto:');
 assert.equal(url.searchParams.get('body').replace(/\r\n/g,'\n'),body);
 assert.equal(url.searchParams.get('subject'),'Review');
});

test('ordinary returned content gets an Open in email button, not only explicit email drafts',async()=>{
 const {readFile}=await import('node:fs/promises');const ts=(await import('typescript')).default;
 const source=await readFile('src/view.ts','utf8');
 const parsed=ts.createSourceFile('view.ts',source,ts.ScriptTarget.Latest,true);
 const cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.members.some(m=>m.name?.getText(parsed)==='addEmailDraftButton'));
 const method=cls.members.find(m=>m.name?.getText(parsed)==='addEmailDraftButton');
 const code=ts.transpileModule(`class Chat {${method.getText(parsed)}}; return Chat;`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const Chat=new Function('emailDraftIn','markdownToEmail','setIcon',code)(M.emailDraftIn,text=>({text:text.replaceAll('**','')}),()=>{});
 const chat=new Chat(),buttons=[],opened=[];chat.openMailDraft=d=>opened.push(d);
 const container={createEl(){const button={setAttr(){}};buttons.push(button);return button;}};
 chat.addEmailDraftButton(container,'**Result:** review completed.');assert.equal(buttons.length,1);
 assert.equal(opened.length,0);buttons[0].onclick();assert.equal(opened[0].body,'Result: review completed.');
 chat.addEmailDraftButton(container,' ');assert.equal(buttons.length,1);
 for(const file of ['src/view.ts','src/previewView.ts']) assert.match(await readFile(file,'utf8'),/launchMailDraft\(\{ \.\.\.(?:draft|d), transport: 'mailto' \}/);
});
