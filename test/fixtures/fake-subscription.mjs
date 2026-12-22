import fs from 'node:fs';
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('test-cli 1.0'); process.exit(0); }
// Codex's feature table (codexUnguardedFeatureArgs), answered before the launch log so tests see only real launches.
if (args[0] === 'features' && args[1] === 'list') { console.log('apps                                     stable             false\nbrowser_use                              stable             true\ncomputer_use                             stable             true\nshell_tool                               stable             true'); process.exit(0); }
if (process.env.MARGINALIA_CLI_TEST_LOG) fs.appendFileSync(process.env.MARGINALIA_CLI_TEST_LOG, JSON.stringify(args) + '\n');
if (args.includes('app-server')) {
  const {createInterface}=await import('node:readline');
  const reply=(id,result)=>process.stdout.write(JSON.stringify({id,result})+'\n');
  const notify=(method,params)=>process.stdout.write(JSON.stringify({method,params})+'\n');
  createInterface({input:process.stdin}).on('line',line=>{
    const m=JSON.parse(line);if(m.id===undefined)return;
    if(process.env.MARGINALIA_CLI_TEST_LOG)fs.appendFileSync(process.env.MARGINALIA_CLI_TEST_LOG+'.rpc',JSON.stringify(m)+'\n');
    if(m.method==='initialize')reply(m.id,{});
    else if(m.method==='model/list')reply(m.id,{data:[{model:'codex-test',isDefault:true}]});
    else if(m.method==='account/read')reply(m.id,{account:{type:'chatgpt',planType:'pro'}});
    else if(m.method==='account/rateLimits/read')reply(m.id,{rateLimits:{limitId:'codex',primary:{usedPercent:5},secondary:{usedPercent:3}}});
    else if(['thread/start','thread/resume'].includes(m.method))reply(m.id,{thread:{id:'codex-saved'}});
    else if(m.method==='turn/start'){
      const text=JSON.stringify(m.params.input);
      if(text.includes('WAIT_FOREVER'))return;
      if(text.includes('FAIL_NOW')){process.stderr.write('Sign in again');process.exit(1);}
      reply(m.id,{turn:{id:'turn'}});
      if(text.includes('BROKEN_JSON')){process.stdout.write('broken\n');return;}
      notify('item/agentMessage/delta',{itemId:'answer',delta:'Résumé — '});
      notify('item/agentMessage/delta',{itemId:'answer',delta:'ready'});
      notify('item/completed',{item:{type:'agentMessage',id:'answer',text:'Résumé — ready'}});
      notify('turn/completed',{turn:{id:'turn',status:'completed'}});
    } else reply(m.id,{});
  });
} else {
let input = '';
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
  if (input.includes('WAIT_FOREVER')) return setTimeout(() => {}, 60_000);
  if (input.includes('FAIL_NOW')) { process.stderr.write('Sign in again'); process.exit(1); }
  if (input.includes('BROKEN_JSON')) { process.stdout.write('broken\n'); return; }
  const events = args.includes('exec') ? [
    { type: 'thread.started', thread_id: 'codex-saved' },
    { type: 'item.completed', item: { id: 'answer', type: 'agent_message', text: 'Résumé — ready' } },
    { type: 'turn.completed' },
  ] : [
    { type: 'system', subtype: 'init', session_id: 'claude-saved' },
    { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Résumé — ready' } } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Résumé — ready' }] } },
    { type: 'result', is_error: false, session_id: 'claude-saved' },
  ];
  const buffer = Buffer.from(events.map(e => JSON.stringify(e)).join('\n') + '\n');
  for (let i = 0; i < buffer.length; i += 7) process.stdout.write(buffer.subarray(i, i + 7));
});

}
