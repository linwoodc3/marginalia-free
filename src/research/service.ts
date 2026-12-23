import { type App, TFile } from 'obsidian';
import { hasProFeature } from '../license/gate';
import { readFileSync, realpathSync, statSync, existsSync } from 'fs';
import path from 'path';
import { resolveAgentPaths } from '../agent/agentPaths';
import { openForum, digest, type Forum, type Family, type Limits, type Thread } from './forum';
import { ForumGateway } from './gateway';
import { ResearchEngine } from './engine';
import { liveExecutor } from './runtime';
import { extractSource, SOURCE_READERS } from './sources';
import type { MarginaliaSettings } from '../types';
import { SOURCE_EXTENSIONS, isResearchCapable, researchLineage } from './config';
import { researchProviders } from '../agent/workProviders';
export { SOURCE_EXTENSIONS, inferFamily } from './config';
export class ResearchService {
    readonly engine: ResearchEngine;
    activity = new Map<string, string>();
    constructor(readonly forum: Forum, private gateway: ForumGateway, readonly app: App, readonly vaultPath: string, private settings: MarginaliaSettings, private pluginDir: string, analysisPath?: string) {
        this.engine = new ResearchEngine(forum, liveExecutor(forum, gateway, settings, pluginDir, analysisPath, vaultPath), (id, text) => this.activity.set(id, text), { freePreview: () => !hasProFeature('research_deep') });
    }
    async create(project: string, question: string, families: Family[], limits: Limits, sourcePaths: string[], linked?: {
        parentThread: string;
        branch: string;
    }): Promise<Thread> {
        if ((!sourcePaths.length && !limits.researchTools?.length) || sourcePaths.length > 100)
            throw new Error('Select one to 100 source files, or allow research tools to find sources.');
        for (const family of families) {
            const provider = researchProviders(this.settings).find(p => p.id === family.providerId);
            if (!provider || !family.model.trim() || !isResearchCapable(family.model) || (!provider.runtime && !provider.models.includes(family.model)))
                throw new Error(`Choose a configured research model for ${family.family}.`);
            family.lineage = researchLineage(family.providerId, family.model);
        }
        let total = 0;
        const root = realpathSync(this.vaultPath);
        const sources: {
            relative: string;
            external: boolean;
            content: string;
            hash: string;
            extraction: string;
            originalBinary?: string;
            originalHash?: string;
        }[] = [];
        for (const relative of [...new Set(sourcePaths)]) {
            // A full path is a file the person chose on this computer; anything else is a vault path.
            const external = path.isAbsolute(relative);
            let full: string, extension: string;
            if (external) {
                full = realpathSync(relative);
                extension = path.extname(full).slice(1).toLowerCase();
                if (!statSync(full).isFile() || !SOURCE_EXTENSIONS.has(extension))
                    throw new Error(`Choose a supported source: ${relative}`);
            }
            else {
                const file = this.app.vault.getAbstractFileByPath(relative);
                if (!(file instanceof TFile) || !SOURCE_EXTENSIONS.has(file.extension.toLowerCase()))
                    throw new Error(`Choose a supported source: ${relative}`);
                full = realpathSync(path.join(root, relative));
                const rel = path.relative(root, full);
                if (rel.startsWith('..') || path.isAbsolute(rel) || relative.split(/[\\/]/).some(p => p.startsWith('.')))
                    throw new Error('Source escapes the vault or selects an internal directory.');
                extension = file.extension.toLowerCase();
            }
            const size = statSync(full).size;
            total += size;
            if (size > 1000000 || total > 20000000)
                throw new Error('Source budget: at most 1 MB per file and 20 MB total. Narrow the scope.');
            const bytes = readFileSync(full);
            if (SOURCE_READERS[extension]) {
                const extracted = await extractSource(bytes, extension, this.pluginDir);
                sources.push({ relative, external, ...extracted, hash: digest(extracted.content) });
                continue;
            }
            if (bytes.includes(0))
                throw new Error('Binary content does not match a supported source format.');
            const content = bytes.toString('utf8');
            sources.push({ relative, external, content, hash: digest(content), extraction: 'UTF-8 text; immutable snapshot' });
        }
        if (linked && !this.forum.items(linked.parentThread).some(i => i.id === linked.branch && i.kind === 'branch'))
            throw new Error('Invalid parent research branch.');
        const t = this.forum.create(project, question, families, limits, 'initializing');
        if (linked)
            this.forum.transaction(() => this.forum.event(t.id, 'linked_investigation', linked));
        // Sources are fully snapshotted before any model is started.
        try {
            for (const s of sources)
                this.forum.add(t.id, 'source', s.relative, { content: s.content, hash: s.hash, originalPath: s.relative, origin: s.external ? 'human-selected file on this computer' : 'human-authorized vault source', extraction: s.extraction, originalBinary: s.originalBinary, originalHash: s.originalHash }, []);
            this.forum.transaction(() => this.forum.event(t.id, 'authorized_source_manifest', sources.map(s => ({ path: s.relative, hash: s.hash }))));
            this.forum.update(t.id, { status: 'paused' });
        }
        catch (err) {
            this.forum.update(t.id, { status: 'initialization_failed', stopReason: 'Source capture did not finish. Create a new investigation; this partial record cannot run.' });
            throw err;
        }
        return this.forum.thread(t.id);
    }
    async dispose(): Promise<void> { await this.engine.shutdown(); await this.gateway.close(); this.forum.close(); }
}
export async function createResearchService(app: App, settings: MarginaliaSettings): Promise<ResearchService> {
    const paths = resolveAgentPaths(app);
    const client = path.join(paths.pluginDir, 'marginalia-research-mcp.cjs');
    if (!existsSync(client))
        throw new Error('Research runtime is missing. Build and sync Marginalia including marginalia-research-mcp.cjs.');
    const forum = await openForum(path.join(paths.pluginDir, 'research.sqlite'), path.join(paths.pluginDir, 'sql-wasm.wasm'));
    const gateway = new ForumGateway(forum);
    try {
        await gateway.start();
        return new ResearchService(forum, gateway, app, paths.vaultPath, settings, paths.pluginDir, paths.analysisMcpServerPath);
    }
    catch (err) {
        forum.close();
        throw err;
    }
}
