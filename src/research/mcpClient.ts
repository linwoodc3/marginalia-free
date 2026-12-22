// Stdio MCP transport. The process never opens SQLite; all authority is task-bound at the host gateway.
import { TOOL_DEFINITIONS } from './tools';
import { request } from 'http';
const endpoint = new URL(process.env.MARGINALIA_RESEARCH_ENDPOINT ?? 'http://127.0.0.1:0/tool');
if (endpoint.protocol !== 'http:' || endpoint.hostname !== '127.0.0.1' || endpoint.pathname !== '/tool')
    throw new Error('Research gateway must be loopback.');
const token = process.env.MARGINALIA_RESEARCH_TOKEN ?? '';
let buffer = Buffer.alloc(0);
let framing: 'newline' | 'header' = 'newline';
function send(value: unknown): void { const body = JSON.stringify(value); process.stdout.write(framing === 'header' ? `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}` : `${body}\n`); }
function call(name: string, args: unknown): Promise<unknown> { return new Promise((resolve, reject) => { const body = JSON.stringify({ name, arguments: args }); const req = request(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => { let data = ''; res.on('data', chunk => { data += String(chunk); if (data.length > 250000)
    req.destroy(new Error('Gateway response too large')); }); res.on('end', () => { try {
    if (res.statusCode !== 200)
        throw new Error(`Gateway rejected request (${res.statusCode})`);
    const parsed = JSON.parse(data) as { error?: unknown; result?: unknown };
    if (parsed.error)
        throw new Error(typeof parsed.error === 'string' ? parsed.error : 'The research gateway refused the request.');
    resolve(parsed.result);
}
catch (err) {
    reject(err instanceof Error ? err : new Error(String(err)));
} }); }); req.setTimeout(15000, () => req.destroy(new Error('Gateway request timed out'))); req.on('error', reject); req.end(body); }); }
async function handle(raw: string): Promise<void> {
    let m: { id?: unknown; method?: unknown; params?: { name?: unknown; arguments?: unknown } };
    try {
        m = JSON.parse(raw) as typeof m;
    }
    catch {
        return;
    }
    if (m.id === undefined)
        return;
    try {
        let result: unknown;
        switch (m.method) {
            case 'initialize':
                result = { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'marginalia-research', version: '1.0.0' } };
                break;
            case 'ping':
                result = {};
                break;
            case 'tools/list':
                result = { tools: TOOL_DEFINITIONS };
                break;
            case 'tools/call':
                try {
                    result = { content: [{ type: 'text', text: JSON.stringify(await call(typeof m.params?.name === 'string' ? m.params.name : '', m.params?.arguments ?? {})) }] };
                }
                catch (err) {
                    result = { isError: true, content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }] };
                }
                break;
            default:
                send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
                return;
        }
        send({ jsonrpc: '2.0', id: m.id, result });
    }
    catch (err) {
        send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: err instanceof Error ? err.message : String(err) } });
    }
}
let queue = Promise.resolve();
((globalThis as { __marginaliaStdin?: NodeJS.ReadableStream }).__marginaliaStdin ?? (process.stdin as NodeJS.ReadableStream)).on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 256000) {
        process.stderr.write('MCP input too large\n');
        process.exit(1);
    }
    for (;;) {
        if (buffer.subarray(0, 15).toString().toLowerCase().startsWith('content-length:')) {
            framing = 'header';
            const end = buffer.indexOf('\r\n\r\n');
            if (end < 0)
                break;
            const size = Number(buffer.subarray(0, end).toString().match(/content-length:\s*(\d+)/i)?.[1]);
            if (!Number.isInteger(size) || size > 128000)
                process.exit(1);
            if (buffer.length < end + 4 + size)
                break;
            const raw = buffer.subarray(end + 4, end + 4 + size).toString();
            buffer = buffer.subarray(end + 4 + size);
            queue = queue.then(() => handle(raw));
        }
        else {
            const end = buffer.indexOf('\n');
            if (end < 0)
                break;
            const raw = buffer.subarray(0, end).toString().trim();
            buffer = buffer.subarray(end + 1);
            if (raw)
                queue = queue.then(() => handle(raw));
        }
    }
});
