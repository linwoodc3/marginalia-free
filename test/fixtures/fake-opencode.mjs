import { createServer } from 'node:http';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
// Minimal stand-in for the real `opencode` binary, used only to exercise
// OpenCodeRuntime's process lifecycle handling (stale-close guard) without
// depending on the real CLI being installed. Controlled entirely via env
// vars so the test can script exact timing:
//   FAKE_OPENCODE_EXIT_DELAY_MS — on SIGTERM, wait this long before actually
//     exiting (simulates a real process that takes a moment to flush stdio
//     after being killed — the exact gap the stale-close guard protects
//     against).
//   FAKE_OPENCODE_LINE — one JSON line to print to stdout immediately.
if (process.argv[2] === '--version') {
  process.stdout.write('1.0.0-fake\n');
  process.exit(0);
}

if (process.argv[2] === 'serve') {
  // The server API Marginalia drives in fast mode (verified shape: OpenCode 1.18.31):
  // POST /session, GET /event (server-sent events), POST /session/:id/prompt_async,
  // POST /permission/:id/reply. FAKE_SERVER_TEXT is the reply; FAKE_PERMISSION=1 asks
  // for one permission first; FAKE_REPLIES_FILE records the replies it receives.
  const streams = [];
  // Each new session gets its own id (fake-session, fake-session-2, ...), as OpenCode does.
  let sessionCount = 0;
  if (process.env.FAKE_SERVE_LOG) appendFileSync(process.env.FAKE_SERVE_LOG, 'serve\n');
  if (process.env.FAKE_CONFIG_FILE) writeFileSync(process.env.FAKE_CONFIG_FILE, readFileSync(process.env.OPENCODE_CONFIG, 'utf8'));
  const send = (type, properties) => { for (const s of streams) s.write(`data: ${JSON.stringify({ type, properties })}\n\n`); };
  const answer = (sid = 'fake-session') => {
    // FAKE_COMPACTIONS=N: OpenCode condenses the conversation N times before replying.
    for (let i = 0; i < Number(process.env.FAKE_COMPACTIONS ?? 0); i++) {
      send('message.part.updated', { part: { id: `compaction-${i}`, sessionID: sid, messageID: `msg-c${i}`, type: 'compaction', auto: true, overflow: false } });
      send('session.compacted', { sessionID: sid });
    }
    send('message.updated', { info: { id: 'msg-1', role: 'assistant', sessionID: sid } });
    send('message.part.updated', { part: { id: `part-1-${sid}`, sessionID: sid, messageID: 'msg-1', type: 'text', text: process.env.FAKE_SERVER_TEXT ?? '' } });
    send('message.part.updated', { part: { id: `part-2-${sid}`, sessionID: sid, messageID: 'msg-1', type: 'step-finish', reason: 'stop' } });
    send('session.idle', { sessionID: sid });
  };
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (c) => { body += c; });
    request.on('end', () => {
      const url = request.url ?? '';
      if (url.startsWith('/event')) {
        response.writeHead(200, { 'Content-Type': 'text/event-stream' });
        streams.push(response);
        response.write(`data: ${JSON.stringify({ type: 'server.connected', properties: {} })}\n\n`);
        return;
      }
      response.setHeader('Content-Type', 'application/json');
      if (request.method === 'POST' && /^\/session(\?|$)/.test(url)) { sessionCount += 1; response.end(JSON.stringify({ id: sessionCount === 1 ? 'fake-session' : `fake-session-${sessionCount}` })); return; }
      const prompted = url.match(/^\/session\/([^/?]+)\/prompt_async/);
      if (request.method === 'POST' && prompted) {
        const sid = prompted[1];
        if (process.env.FAKE_PROMPT_FILE) writeFileSync(process.env.FAKE_PROMPT_FILE, body);
        if (process.env.FAKE_PROMPT_DIR) writeFileSync(`${process.env.FAKE_PROMPT_DIR}/${sid}.json`, body);
        response.statusCode = 204;
        response.end();
        setTimeout(() => {
          if (process.env.FAKE_PERMISSION === '1') send('permission.asked', { id: 'perm-1', sessionID: sid, permission: 'bash', patterns: ['ls'] });
          else if (process.env.FAKE_PERMISSION === 'connector') send('permission.asked', { id: 'perm-1', sessionID: sid, permission: 'mail_send_message', patterns: ['message-1'] });
          else if (process.env.FAKE_PERMISSION === 'subagent') {
            // A delegated helper's child session asks; the main turn then finishes.
            send('session.created', { sessionID: `${sid}-child`, info: { id: `${sid}-child`, parentID: sid, title: 'Check the sources (@marginalia-vault-helper subagent)' } });
            send('permission.asked', { id: 'perm-2', sessionID: `${sid}-child`, permission: 'webfetch', patterns: ['https://example.org'] });
            setTimeout(() => answer(sid), 10);
          }
          else answer(sid);
        }, 10);
        return;
      }
      if (request.method === 'POST' && url.startsWith('/permission/perm-1/reply')) {
        if (process.env.FAKE_REPLIES_FILE) writeFileSync(process.env.FAKE_REPLIES_FILE, JSON.parse(body || '{}').reply ?? '');
        response.end('true');
        setTimeout(() => answer(process.env.FAKE_PERMISSION_SESSION ?? 'fake-session'), 10);
        return;
      }
      if (url.startsWith('/session')) {
        response.end(JSON.stringify([{ id: 'fake-session', time: { updated: Date.now() } }]));
        return;
      }
      response.statusCode = 404;
      response.end('{}');
    });
  });
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 41234;
    process.stdout.write(`opencode server listening on http://127.0.0.1:${port}\n`);
  });
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
  await new Promise(() => {});
}

if (process.env.FAKE_FORBID_RUN === '1' && process.argv[2] === 'run') {
  process.stderr.write('fast mode must not start opencode run\n');
  process.exit(2);
}

const line = process.env.FAKE_OPENCODE_LINE;
if (line) process.stdout.write(line + '\n');

// FAKE_OPENCODE_STDERR_LINES — JSON array of log lines written to stderr
// 30ms apart, the way OpenCode logs each failed provider call it retries.
const stderrLines = process.env.FAKE_OPENCODE_STDERR_LINES ? JSON.parse(process.env.FAKE_OPENCODE_STDERR_LINES) : [];
stderrLines.forEach((text, i) => setTimeout(() => process.stderr.write(text + '\n'), 30 * (i + 1)));

const delay = Number(process.env.FAKE_OPENCODE_EXIT_DELAY_MS || '0');
// A signal listener alone does not keep Node alive. Keep the cancellable
// fixture running until SIGTERM so scheduler timing cannot make it exit first.
const keepAlive = delay > 0 ? setInterval(() => {}, 1000) : null;
process.on('SIGTERM', () => {
  if (process.env.FAKE_OPENCODE_CANCEL_LINE) process.stdout.write(process.env.FAKE_OPENCODE_CANCEL_LINE + '\n');
  setTimeout(() => {
    if (keepAlive) clearInterval(keepAlive);
    process.exit(1);
  }, delay);
});
if (process.env.FAKE_OPENCODE_READY_FILE) writeFileSync(process.env.FAKE_OPENCODE_READY_FILE, 'ready');

// Instant-exit variant (delay=0, no SIGTERM expected): exit on its own so a
// turn that isn't cancelled still completes.
// FAKE_OPENCODE_EXIT_CODE sets that exit's code (OpenCode exits 1 after a final error event).
if (delay === 0) setTimeout(() => process.exit(Number(process.env.FAKE_OPENCODE_EXIT_CODE || '0')), 20 + 30 * stderrLines.length);
