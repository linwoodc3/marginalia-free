import { createServer, type Server } from 'http';
import { randomBytes } from 'crypto';
import { ForumTools } from './tools';
import { type Forum, type Access } from './forum';
export class ForumGateway {
    private server: Server;
    private sessions = new Map<string, {
        tools: ForumTools;
        calls: number;
    }>();
    url = '';
    constructor(private forum: Forum) {
        this.server = createServer((req, res) => {
            const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
            const session = this.sessions.get(token);
            // Not a browser API. No CORS; reject Origin even for a valid token.
            if (req.method !== 'POST' || req.url !== '/tool' || req.headers.origin || !session) {
                res.writeHead(403);
                res.end('Forbidden');
                req.resume();
                return;
            }
            if (++session.calls > 400) {
                res.writeHead(429);
                res.end('Tool-call budget exhausted');
                req.resume();
                return;
            }
            let body = '';
            let ended = false;
            req.setTimeout(10000, () => req.destroy());
            req.on('data', (chunk: Buffer) => { body += chunk.toString('utf8'); if (Buffer.byteLength(body) > 128000) {
                ended = true;
                res.writeHead(413);
                res.end('Request too large');
                req.destroy();
            } });
            req.on('end', () => { if (ended)
                return; try {
                const input = JSON.parse(body) as { name?: unknown; arguments?: unknown };
                const result = session.tools.call(typeof input.name === 'string' ? input.name : '', input.arguments ?? {});
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ result }));
            }
            catch (err) {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
            } });
        });
    }
    async start(): Promise<void> { await new Promise<void>((resolve, reject) => { this.server.once('error', reject); this.server.listen(0, '127.0.0.1', () => resolve()); }); const address = this.server.address(); if (!address || typeof address === 'string')
        throw new Error('No research gateway address'); this.url = `http://127.0.0.1:${address.port}/tool`; }
    grant(access: Access): string { const token = randomBytes(32).toString('hex'); this.sessions.set(token, { tools: new ForumTools(this.forum, access), calls: 0 }); return token; }
    revoke(token: string): void { this.sessions.delete(token); }
    async close(): Promise<void> { this.sessions.clear(); await new Promise<void>(resolve => this.server.close(() => resolve())); }
}
