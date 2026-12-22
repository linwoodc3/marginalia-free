import type { MarginaliaSettings } from '../types';
import { discoverAllAgentCapabilities } from './connectors';
import { discoverSkillsFromSources, skillSourcesFor, type SkillInfo } from './skillRegistry';
import { detectSkillReach, pluginSkillMembership, type CatalogInputs, type SkillReach } from './capabilityCatalog';

/** Reach is read from skill files; remember it per file so reopening the panel is quick. */
const reachCache = new Map<string, { body: string; reach: SkillReach | null }>();

async function reachFor(skill: SkillInfo): Promise<SkillReach | null> {
  const cached = reachCache.get(skill.path);
  if (cached && cached.body === skill.body) return cached.reach;
  const reach = await detectSkillReach(skill);
  reachCache.set(skill.path, { body: skill.body, reach });
  return reach;
}

/**
 * Every plugin, skill and connector, on or off, for the Plugins panel and
 * Settings. Uses the same folders a conversation does.
 */
export async function loadCatalogInputs(settings: MarginaliaSettings, pluginDir: string, vaultPath?: string): Promise<CatalogInputs> {
  const all = await discoverAllAgentCapabilities(settings);
  const skills = await discoverSkillsFromSources(skillSourcesFor(pluginDir, all, settings.skillFolders, vaultPath));
  const plugins = await pluginSkillMembership(all.installedPlugins);
  const reach = new Map<string, SkillReach | null>();
  await Promise.all(skills.map(async (skill) => { reach.set(skill.path, await reachFor(skill)); }));
  return { plugins, skills, connectors: all.mcpServers, connectorSources: all.mcpServerSources, reach };
}
