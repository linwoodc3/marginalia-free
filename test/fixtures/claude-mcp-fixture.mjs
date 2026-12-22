let buffer = '';
function send(id, result) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n'); }
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  for (;;) {
    const at = buffer.indexOf('\n'); if (at < 0) break;
    const line = buffer.slice(0, at); buffer = buffer.slice(at + 1);
    let message; try { message = JSON.parse(line); } catch { continue; }
    if (message.id === undefined) continue;
    if (message.method === 'initialize') send(message.id, { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'claude-parity-fixture', version: '1.0' } });
    else if (message.method === 'tools/list') send(message.id, { tools: [{ name: 'lookup', description: 'Return the test canary for the requested query.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'], additionalProperties: false }, annotations: { readOnlyHint: true } }] });
    else if (message.method === 'tools/call') send(message.id, { content: [{ type: 'text', text: `MCP_CANARY:${message.params.arguments.query}` }] });
    else send(message.id, {});
  }
});
