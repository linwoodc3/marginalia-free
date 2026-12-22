/** Native summary artifact/export proof using a clearly labelled fixture, never a live corpus. */
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'tmp-artifacts/summary-report-validation');
(async () => {
  await fs.mkdir(out, {recursive:true});
  await esbuild.build({entryPoints:[path.join(root,'src/services/summaryReport.ts')],bundle:true,platform:'node',format:'cjs',outfile:path.join(out,'writer.cjs'),loader:{'.ttf':'base64','.txt':'text'},logLevel:'error'});
  const {saveSummaryReport}=require(path.join(out,'writer.cjs'));
  const result={skillName:'Document summary',statusLine:'Validation fixture — no live corpus analyzed',executiveSummary:'This fixture checks the native HTML and Word report outputs. It is not a summary of user documents.',caveat:'Visual observations are model interpretations. Unreadable figures and unresolved reviews must remain visible.',keyPoints:['Report headings and source links remain readable.','The report records source coverage and qualifications.'],fullAnalysis:'### Agreements\n- Fixture reports agree on the stated scope.\n\n### Contradictions\n- No real-source judgment is made by this fixture.\n\n### Visual findings\n- Illustrative visual observation with page locator (fixture.pdf, page 1).\n\n### Gaps\n- Live provider interpretation is not exercised.\n\n### Sources\n- [Fixture source](https://example.org/source)',citations:[]};
  const runDocTools=async(command,args)=>{
    const file=path.join(out,`args-${command}.json`);await fs.writeFile(file,JSON.stringify(args));
    const run=await execFile(process.execPath,[path.join(root,'doc-tools.cjs'),command,file],{maxBuffer:20*1024*1024});
    return JSON.parse(run.stdout);
  };
  const options={vaultPath:path.join(out,'fixture-vault'),result,planMarkdown:'### Reading plan\nInventory the selected sources, inspect visual coverage, assign bounded source work, review concerns and synthesize a report.',runDocTools};
  const html=await saveSummaryReport({...options,format:'html'});
  const docx=await saveSummaryReport({...options,format:'docx'});
  assert.match(await fs.readFile(html.path,'utf8'),/Coverage and limitations/);
  const word=await runDocTools('docx-to-html',{inputPath:docx.path});
  assert.match(word.html,/Validation fixture/);
  assert.match(word.html,/Reading plan/);
  const browser=await chromium.launch({headless:true});
  const errors=[];
  try {
    for(const width of [320,1280]) {
      const page=await browser.newPage({viewport:{width,height:900}});
      page.on('pageerror',e=>errors.push(e.message));
      page.on('requestfailed',r=>errors.push(r.url()));
      await page.setContent(html.html,{waitUntil:'load'});
      await page.getByRole('heading',{name:'Document summary report',exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'report overflows');
      assert.equal(await page.locator('a[href="https://example.org/source"]').count(),1);
      await page.screenshot({path:path.join(out,`report-${width}.png`),fullPage:true});
      await page.close();
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
  await fs.writeFile(path.join(out,'artifacts.json'),JSON.stringify({html:html.path,docx:docx.path},null,2));
  console.log('PASS: real HTML and native DOCX artifacts; native Word readback; standalone report at 320/1280, clickable source links, no overflow or browser errors.');
})().catch(error=>{console.error(error);process.exitCode=1;});
