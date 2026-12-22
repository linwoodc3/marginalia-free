import type { App, TFile, WorkspaceLeaf, WorkspaceParent } from 'obsidian';

/**
 * Where the chat and the preview open.
 *
 * "full": the chat opens in the main area and the left and right sidebars are hidden,
 * so it fills Obsidian. Everything else — previews (an artifact, findings, a page) and
 * documents of every type — opens as its own tab in the work area beside the chat;
 * closing the last of those tabs gives the chat the full width back. The chat is never
 * covered: only the preview's Expand button lifts a tab over it, and only until
 * "Return to chat".
 * "sidebar": the earlier layout, with the chat in the left sidebar and previews as main-area tabs.
 */
export type ChatPlacement = 'full' | 'sidebar';

export const DEFAULT_CHAT_PLACEMENT: ChatPlacement = 'full';

/** The chat's view type. Kept here (not imported from view.ts) so this module stays free of the chat's dependencies. */
export const CHAT_VIEW_TYPE = 'marginalia-ai-partner';

/** True when the leaf sits in the main area (not a sidebar and not a pop-out window). */
function inMainArea(app: App, leaf: WorkspaceLeaf): boolean {
  return leaf.getRoot() === app.workspace.rootSplit;
}

/** The main-area chat, if the chat lives there ("full" placement). */
function mainAreaChat(app: App, chatViewType: string): WorkspaceLeaf | undefined {
  // With chats in more than one group, the group holding most of them is the chat's home.
  const chats = app.workspace.getLeavesOfType(chatViewType).filter((leaf) => inMainArea(app, leaf));
  const count = (leaf: WorkspaceLeaf) => chats.filter((other) => other.parent === leaf.parent).length;
  return chats.reduce<WorkspaceLeaf | undefined>((best, leaf) => (!best || count(leaf) > count(best) ? leaf : best), undefined);
}

function mainAreaLeaves(app: App): WorkspaceLeaf[] {
  const leaves: WorkspaceLeaf[] = [];
  app.workspace.iterateRootLeaves((leaf) => { leaves.push(leaf); });
  return leaves;
}

/**
 * The tab group beside the chat that holds previews and documents: the group of the
 * most recently used main-area leaf that is not in the chat's own group.
 */
function workAreaGroup(app: App, chat: WorkspaceLeaf, except?: WorkspaceLeaf): WorkspaceParent | null {
  const candidates = mainAreaLeaves(app).filter((leaf) => leaf !== except && leaf.parent && leaf.parent !== chat.parent);
  if (!candidates.length) return null;
  const recent = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
  return (recent && candidates.includes(recent) ? recent : candidates[candidates.length - 1]).parent;
}

/**
 * A new, empty tab in the work area. With the chat in the main area it joins the tab
 * group beside the chat, or splits that group off to the right of the chat if there is
 * none yet; it never lands in the chat's own group, so the chat stays in view.
 * With the chat in the sidebar it is an ordinary main-area tab.
 */
export function newWorkAreaLeaf(app: App, chatViewType: string = CHAT_VIEW_TYPE, except?: WorkspaceLeaf): WorkspaceLeaf {
  const chat = mainAreaChat(app, chatViewType);
  if (!chat) return app.workspace.getLeaf('tab');
  const group = workAreaGroup(app, chat, except);
  if (group) {
    const index = (group as unknown as { children?: unknown[] }).children?.length ?? 0;
    return app.workspace.createLeafInParent(group, index);
  }
  return app.workspace.createLeafBySplit(chat, 'vertical');
}

/**
 * A new tab for another chat, in the chat's own tab group (main area or sidebar), so
 * chats sit together and never land among previews and documents in the work area.
 */
export function newChatLeaf(app: App, chatViewType: string = CHAT_VIEW_TYPE): WorkspaceLeaf {
  const chat = mainAreaChat(app, chatViewType) ?? app.workspace.getLeavesOfType(chatViewType)[0];
  const group = chat?.parent;
  if (!group) return app.workspace.getLeaf('tab');
  const index = (group as unknown as { children?: unknown[] }).children?.length ?? 0;
  return app.workspace.createLeafInParent(group, index);
}

/**
 * A preview leaf for new content: always its own new tab, so opening something else
 * never replaces what is already shown. `isShowing` lets a caller reopen content that
 * is already in a tab (the chat's result carousel) by bringing that tab forward instead
 * of opening a duplicate.
 */
export async function previewLeaf(app: App, chatViewType: string, previewViewType: string, isShowing?: (leaf: WorkspaceLeaf) => boolean): Promise<WorkspaceLeaf> {
  const existing = isShowing ? app.workspace.getLeavesOfType(previewViewType).find(isShowing) : undefined;
  if (existing) return existing;
  const leaf = newWorkAreaLeaf(app, chatViewType);
  await leaf.setViewState({ type: previewViewType, active: false });
  return leaf;
}

/**
 * Opens a document of any type (Markdown, Word, Excel, PowerPoint, PDF, image, …) as a
 * tab in the work area. A document already open in the main area is brought forward
 * rather than opened twice.
 */
export async function openFileInWorkArea(app: App, file: TFile, chatViewType: string = CHAT_VIEW_TYPE): Promise<WorkspaceLeaf> {
  const open = mainAreaLeaves(app).find((leaf) => (leaf.view as { file?: TFile | null } | undefined)?.file === file);
  if (open) { await app.workspace.revealLeaf(open); return open; }
  const leaf = newWorkAreaLeaf(app, chatViewType);
  await leaf.openFile(file);
  await app.workspace.revealLeaf(leaf);
  return leaf;
}

/**
 * Keeps the chat's tab group for chats only. Anything opened there by something outside
 * Marginalia's own code (a wiki link, the quick switcher, a "new tab", another plugin)
 * is moved, with its state, to a tab in the work area beside the chat. Returns how many
 * tabs moved. Does nothing when the chat is in the sidebar.
 */
export async function keepChatGroupClear(app: App, chatViewType: string = CHAT_VIEW_TYPE): Promise<number> {
  const chat = mainAreaChat(app, chatViewType);
  if (!chat?.parent) return 0;
  const strays = mainAreaLeaves(app).filter((leaf) => leaf.parent === chat.parent && leaf.getViewState().type !== chatViewType);
  for (const stray of strays) {
    const state = stray.getViewState();
    const target = newWorkAreaLeaf(app, chatViewType, stray);
    await target.setViewState({ ...state, active: true });
    stray.detach();
    await app.workspace.revealLeaf(target);
  }
  // Chats belong together: a chat tab that ended up among previews and documents (a restored
  // layout, a drag) moves back into the chat's group. One still answering stays until it
  // finishes, because closing its tab would stop the answer.
  const home = chat.parent;
  // One chat pane: stacked tabs would lay every chat side by side, so the chat group stays unstacked.
  const group = home as unknown as { isStacked?: boolean; setStacked?: (stacked: boolean) => void };
  if (group.isStacked && typeof group.setStacked === 'function') group.setStacked(false);
  const strayChats = mainAreaLeaves(app).filter((leaf) => leaf.parent && leaf.parent !== home
    && leaf.getViewState().type === chatViewType && !(leaf.view as { busy?: boolean }).busy);
  for (const stray of strayChats) {
    const state = stray.getViewState();
    stray.detach();
    const index = (home as unknown as { children?: unknown[] }).children?.length ?? 0;
    await app.workspace.createLeafInParent(home, index).setViewState({ ...state, active: false });
  }
  if (strays.length || strayChats.length) await app.workspace.revealLeaf(chat);
  return strays.length + strayChats.length;
}

/** Opens or reveals the chat where the placement says. A chat already open stays where it is. */
export async function openChatLeaf(app: App, chatViewType: string, placement: ChatPlacement): Promise<void> {
  const existing = app.workspace.getLeavesOfType(chatViewType)[0];
  if (existing) { await app.workspace.revealLeaf(existing); return; }
  const leaf = placement === 'full' ? app.workspace.getLeaf('tab') : app.workspace.getLeftLeaf(false);
  if (!leaf) return;
  await leaf.setViewState({ type: chatViewType, active: true });
  if (placement === 'full') hideSidebars(app);
  await app.workspace.revealLeaf(leaf);
}

/**
 * Moves a chat left in the sidebar by an older layout into the main area. Run only once the
 * layout is ready at startup, before any conversation is running, so no reply is cut off.
 */
export async function moveChatToMainArea(app: App, chatViewType: string): Promise<boolean> {
  const sidebarChat = app.workspace.getLeavesOfType(chatViewType).find((leaf) => { const root = leaf.getRoot(); return root === app.workspace.leftSplit || root === app.workspace.rightSplit; });
  if (!sidebarChat) return false;
  const state = sidebarChat.getViewState();
  const leaf = app.workspace.getLeaf('tab');
  await leaf.setViewState({ ...state, active: true });
  sidebarChat.detach();
  hideSidebars(app);
  return true;
}

function hideSidebars(app: App): void {
  app.workspace.leftSplit.collapse();
  app.workspace.rightSplit.collapse();
}
