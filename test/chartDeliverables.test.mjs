import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-chart-'));
const require = createRequire(import.meta.url);
await esbuild.build({entryPoints:['src/services/responseDeliverable.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'response.cjs')});
await esbuild.build({entryPoints:['src/services/workProducts.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'products.cjs')});
const { standaloneSvgFromResponse, saveResponseDeliverable, responseFormat } = require(path.join(dir,'response.cjs'));
const { workProductPrompt } = require(path.join(dir,'products.cjs'));
test.after(() => rm(dir,{recursive:true,force:true}));
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>Spending</title><desc>Two categories, values 10 and 20.</desc><rect x="0" y="0" width="10" height="20"/></svg>';
test('chart format survives prompt dispatch without changing preferred Word output', () => {
  for (const format of ['html','svg']) {
    const prompt = workProductPrompt('chart','Compare the supplied spending data',format);
    assert.equal(responseFormat(prompt,'docx'),format);
    assert.match(prompt,/never invent missing data/);
    assert.match(prompt,/execution tool/);
    assert.match(prompt,/data table/);
  }
  assert.throws(()=>workProductPrompt('chart','Chart','docx'),/HTML or SVG/);
});
test('SVG fallback saves a real parsed graphic and refuses prose or active content', async () => {
  assert.equal(standaloneSvgFromResponse('```svg\n'+svg+'\n```'),svg);
  const file = await saveResponseDeliverable(dir,'svg',svg,()=>{throw new Error('not a conversion');});
  assert.equal(await readFile(file,'utf8'),svg);
  for (const bad of ['Here is a chart',svg.replace('</svg>','<script>alert(1)</script></svg>'),svg.replace('<rect','<rect onclick="alert(1)"'),svg.replace('<rect','<image href="https://example.org/x"/><rect'),svg.replace('<rect','<rect style="fill:url(https://example.org/x)"'),svg.replace('</svg>','<broken></svg>')]) {
    assert.throws(()=>standaloneSvgFromResponse(bad));
  }
  await assert.rejects(saveResponseDeliverable(dir,'svg','I need your data',()=>{}),/standalone SVG/);
});
