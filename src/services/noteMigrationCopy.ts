/**
 * Every app and service Marginalia can bring notes in from, and how each one gets its notes out.
 *
 * The export steps are written from general knowledge of each app and were NOT checked against
 * the apps' current help pages. Menu names move; the screen tells the person so. Check a source
 * against its official export help before changing what the screen promises about it.
 *
 * `how` says what Marginalia reads itself:
 *  - markdown: a folder (or zip) of Markdown or text notes, with their pictures and files
 *  - enex: Evernote export files (.enex)
 *  - html: a folder (or zip) of HTML pages
 *  - keep: Google Takeout's Keep folder (JSON notes)
 *  - docx: Word documents (.docx), one note each
 *  - obsidian: notes already in this vault
 *  - guide: no export Marginalia reads itself; the screen walks through the Obsidian Importer
 *    plugin (or the app's own export), then Marginalia organizes whatever lands in the vault.
 */
export type SourceHow = 'markdown' | 'enex' | 'html' | 'keep' | 'docx' | 'obsidian' | 'guide';
export type SourceGroup = 'obsidian' | 'notes' | 'knowledge' | 'documents' | 'journals' | 'reading';

export interface MigrationSource {
  id: string;
  name: string;
  group: SourceGroup;
  how: SourceHow;
  /** What to do in the other app, in the order to do it. */
  steps: string[];
  /** What Marginalia expects to be handed. */
  formats: string;
  /** What usually does not carry over. Said before anything is moved. */
  losses: string[];
  /** Extra words people type when looking for it. */
  also?: string[];
  /** Where the steps were compared with the app's own instructions. Missing means they were not checked. */
  check?: SourceCheck;
}

/** `official` = the app's or Obsidian's own help pages; `community` = forum and help-center posts by users and staff, not the app's manual. */
export interface SourceCheck { level: 'official' | 'community'; url: string; note?: string }
/** The day the steps were last compared. Steps without a `check` come from general knowledge and were not compared. */
export const STEPS_CHECKED_ON = '2026-12-27';

export const SOURCE_GROUP_LABEL: Record<SourceGroup, string> = {
  obsidian: 'Already in Obsidian',
  notes: 'Note apps',
  knowledge: 'Knowledge and outliner tools',
  documents: 'Documents and wikis',
  journals: 'Journals',
  reading: 'Saved reading',
};
export const SOURCE_GROUP_ORDER: SourceGroup[] = ['obsidian', 'notes', 'knowledge', 'documents', 'journals', 'reading'];

const MD_EXPORT = 'A folder or .zip of Markdown (.md) or text (.txt) notes';
const HTML_EXPORT = 'A folder or .zip of web pages (.html)';
export const IMPORTER_STEP = "Install the Importer plugin from Obsidian's community plugins, open it, choose this app, and import into a new folder.";
const USE_FOLDER = 'Then come back here and pick the folder the notes landed in. Marginalia will organize them from there.';

function md(id: string, name: string, group: SourceGroup, exportStep: string, losses: string[], also: string[] = []): MigrationSource {
  return { id, name, group, how: 'markdown', steps: [exportStep, 'Save the export somewhere you can find it, such as your Downloads folder.'], formats: MD_EXPORT, losses, also };
}
function guide(id: string, name: string, group: SourceGroup, steps: string[], losses: string[], also: string[] = []): MigrationSource {
  return { id, name, group, how: 'guide', steps: [...steps, USE_FOLDER], formats: 'The folder in your vault where the notes landed', losses, also };
}
function docx(id: string, name: string, group: SourceGroup, exportStep: string, losses: string[], also: string[] = []): MigrationSource {
  return { id, name, group, how: 'docx', steps: [exportStep, 'Put all the downloaded files in one folder.'], formats: 'A folder of Word (.docx) files', losses, also };
}

export const MIGRATION_SOURCES: MigrationSource[] = [
  {
    id: 'obsidian', name: 'My Obsidian vault, as it is', group: 'obsidian', how: 'obsidian',
    steps: ['Nothing to export. Marginalia reads the notes already in this vault.'],
    formats: 'A folder in this vault, or the whole vault',
    losses: ['Notes are only moved, never rewritten. Links update through Obsidian, the same as when you drag a note yourself.'],
    also: ['existing vault', 'organize', 'clean up', 'messy', 'reorganize'],
  },
  {
    id: 'notion', name: 'Notion', group: 'notes', how: 'markdown',
    steps: ['In Notion, open Settings, then Export all workspace content (or export one page with its subpages).', 'Choose Markdown & CSV, and include subpages.', 'Download the .zip. Notion emails the link for large workspaces.'],
    formats: 'The .zip Notion gives you, or the unzipped folder',
    losses: ['Databases become notes with properties, plus a table note, not live databases. Relations, rollups, formulas, synced blocks and most embeds do not carry over.', 'Comments and page history stay in Notion.'],
    also: ['notion.so'],
  },
  {
    id: 'onenote', name: 'Microsoft OneNote', group: 'notes', how: 'guide',
    steps: ['OneNote has no simple Markdown export. The Importer plugin can read your notebooks after you sign in to Microsoft.', IMPORTER_STEP, USE_FOLDER],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Handwriting and ink, free placement on the page, audio recordings and some formatting do not carry over cleanly.'],
    also: ['one note', 'microsoft notes'],
  },
  {
    id: 'evernote', name: 'Evernote', group: 'notes', how: 'enex',
    steps: ['In Evernote on a computer, select a notebook (or several notes), then choose Export and pick the ENEX format.', 'Do this for each notebook you want. Each one becomes one .enex file.', 'Keep all the .enex files together in one folder.'],
    formats: 'One or more .enex files',
    losses: ['Web clippings can bring clutter; Marginalia keeps the text and links.', 'Reminders, shared-note settings, note history and some formatting do not carry over.'],
  },
  {
    id: 'apple-notes', name: 'Apple Notes', group: 'notes', how: 'guide',
    steps: ['Apple Notes has no official export. On a Mac, the Importer plugin can read the Notes app after you allow access.', IMPORTER_STEP, 'Notes you locked with a password cannot be read. Unlock them in Notes first and import again.', USE_FOLDER],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Drawings, some tables and checklists may flatten. Mac only; a phone alone cannot do this.'],
    also: ['icloud notes', 'iphone notes', 'mac notes'],
  },
  {
    id: 'google-keep', name: 'Google Keep', group: 'notes', how: 'keep',
    steps: ['Go to Google Takeout (takeout.google.com) and choose only Keep.', 'Create the export and download the .zip.'],
    formats: 'The Takeout .zip, or the unzipped Keep folder',
    losses: ['Note colors and reminders are dropped. Drawings and photos arrive as files next to the note.'],
    also: ['keep notes', 'google notes'],
  },
  md('bear', 'Bear', 'notes', 'In Bear, select all notes, then File, Export Notes, and choose Markdown (or TextBundle). Include attachments.', ['Nested tags may need a look. Sketches and some table formatting do not carry over.']),
  md('simplenote', 'Simplenote', 'notes', 'In Simplenote, open Settings, then Export Notes. You get a .zip of text files.', ['Tags and pinned state may not come across.']),
  md('standard-notes', 'Standard Notes', 'notes', 'In Standard Notes, open Account, then Data Backups, and export your notes as text.', ['Text exports carry the words and dates only.']),
  md('joplin', 'Joplin', 'notes', 'In Joplin, choose File, Export all, and pick Markdown (a folder).', ['Notebooks become folders; tags may not come across. Note history stays in Joplin.']),
  md('upnote', 'UpNote', 'notes', 'In UpNote, open Settings, then Export, and choose Markdown for all notes.', ['Check tags after the move.']),
  md('ulysses', 'Ulysses', 'notes', 'In Ulysses, select your sheets and choose File, Export, then Markdown (or Text) with media.', ['Keywords and goals do not carry over; groups become folders.']),
  md('agenda', 'Agenda', 'notes', 'In Agenda, choose File, Export, and pick Markdown for the notes you want.', ['Dates linked to notes and categories need a look after the move.']),
  md('drafts', 'Drafts', 'notes', 'In Drafts, export your drafts as Markdown or text.', ['Actions and workspaces stay in Drafts.']),
  md('craft', 'Craft', 'notes', 'In Craft, select your documents and choose Export, then Markdown with images.', ['Cards, nested pages and some blocks flatten to text.']),
  md('notesnook', 'Notesnook', 'notes', 'In Notesnook, open Settings, then Export, and choose Markdown.', ['Tags and colors may need a look.']),
  md('amplenote', 'Amplenote', 'notes', 'In Amplenote, open Settings, then Backup or Export, and download your notes as Markdown.', ['Task scores and calendar links do not carry over.']),
  md('supernotes', 'Supernotes', 'notes', 'In Supernotes, open Settings, then Export, and choose Markdown.', ['Card layout and some links need a look.']),
  guide('samsung-notes', 'Samsung Notes', 'notes', ['In Samsung Notes, open a note, choose Save as file, and pick Word. Do this for each note you want.', 'Put the files in one folder inside your vault.'], ['Handwriting becomes an image or PDF page, not text.'], ['galaxy notes']),
  guide('sticky-notes', 'Microsoft Sticky Notes', 'notes', ['Copy each note into a text file. Save them in one folder inside your vault.'], ['Colors and positions do not carry over.']),
  guide('zoho-notebook', 'Zoho Notebook', 'notes', ['In Zoho Notebook, export your notebooks as HTML or text if offered.', 'Put the export in a folder inside your vault.'], ['Cards and colors flatten to text.']),

  md('roam', 'Roam Research', 'knowledge', 'In Roam, open the three-dot menu, choose Export All, and pick Markdown.', ['Block references become plain text; daily notes become dated notes.']),
  md('logseq', 'Logseq', 'knowledge', 'Logseq keeps plain Markdown files in a folder. Copy that graph folder (its "pages" and "journals" folders).', ['Block references and queries become plain text. Journals become dated notes.']),
  md('remnote', 'RemNote', 'knowledge', 'In RemNote, open Settings, then Export, and choose Markdown for all.', ['Flashcards and spaced-repetition history stay in RemNote.']),
  md('tana', 'Tana', 'knowledge', 'In Tana, export your workspace as Markdown if the export offers it.', ['Supertags, fields and live searches do not carry over.']),
  md('capacities', 'Capacities', 'knowledge', 'In Capacities, open Settings, then Export, and choose Markdown.', ['Object types become folders or properties; some embeds flatten.']),
  guide('anytype', 'Anytype', 'knowledge', ['In Anytype, export your space as Markdown.', 'Put the export in a folder inside your vault.'], ['Types, relations and sets do not carry over as live objects.']),
  md('reflect', 'Reflect', 'knowledge', 'In Reflect, open Settings, then Export, and download your notes as Markdown.', ['Backlinks come across as links in the text.']),
  md('mem', 'Mem', 'knowledge', 'In Mem, open Settings, then Export, and choose Markdown.', ['Collections become tags or folders; AI summaries do not carry over.']),
  md('heptabase', 'Heptabase', 'knowledge', 'In Heptabase, open Settings, then Export, and choose Markdown for your cards.', ['Whiteboard layout does not carry over, only the cards.']),
  md('trilium', 'Trilium Notes', 'knowledge', 'In Trilium, right-click the root note, choose Export subtree, and pick Markdown.', ['Attributes and relations need a look.']),
  md('zettlr', 'Zettlr', 'knowledge', 'Zettlr works on a plain Markdown folder. Copy that folder.', ['Nothing important; links with IDs stay as written.']),
  md('foam', 'Foam', 'knowledge', 'Foam notes are a folder of Markdown files in a VS Code project. Copy the notes folder.', ["Foam's workspace settings do not carry over."]),
  md('dendron', 'Dendron', 'knowledge', 'Dendron notes are a vault folder of Markdown files. Copy the vault folder.', ['Hierarchy by dotted names (a.b.c.md) stays in the file name.']),
  md('tiddlywiki', 'TiddlyWiki', 'knowledge', 'In TiddlyWiki, export all tiddlers as individual files (Markdown or text if available).', ['Tiddler fields and macros do not carry over.']),
  md('zim', 'Zim Desktop Wiki', 'knowledge', 'Zim keeps plain text notes in a folder. Copy the notebook folder.', ['Wiki-style markup may need a look.']),
  md('workflowy', 'WorkFlowy', 'knowledge', 'In WorkFlowy, open the menu, choose Export, and pick Plain text or Markdown.', ['One big outline becomes one note.']),
  md('dynalist', 'Dynalist', 'knowledge', 'In Dynalist, open Settings, then Export, and choose Markdown or text for all documents.', ['Nested lists come across as indented bullets.']),

  docx('google-docs', 'Google Docs', 'documents', 'In Google Drive, select your documents, right-click, then Download. Drive gives you .docx files.', ['Comments and suggestions stay in Google. Complex tables and drawings may flatten.'], ['gdocs', 'google drive']),
  docx('word', 'Microsoft Word', 'documents', 'Gather the .docx files you want into one folder.', ['Tracked changes, comments, headers and footers do not carry over.'], ['docx', 'office']),
  docx('pages', 'Apple Pages', 'documents', 'In Pages, choose File, Export To, then Word. Do this for each document you want.', ['Layout and fonts do not carry over.']),
  docx('quip', 'Quip', 'documents', 'In Quip, open each document and choose Export as .docx.', ['Comments, live apps and spreadsheets do not carry over.']),
  md('dropbox-paper', 'Dropbox Paper', 'documents', 'In Dropbox Paper, open each doc, choose the three-dot menu, then Download, and pick Markdown.', ['Comments and task assignments stay in Paper.']),
  { id: 'confluence', name: 'Confluence', group: 'documents', how: 'html', steps: ['In Confluence, open Space settings, then Export space, and choose HTML.', 'Download the .zip when it is ready.'], formats: HTML_EXPORT, losses: ['Macros, page history and permissions stay in Confluence.'], also: ['atlassian', 'wiki'] },
  { id: 'coda', name: 'Coda', group: 'documents', how: 'html', steps: ['In Coda, open each doc, choose the doc menu, then Export, and pick HTML or Markdown.', 'Put the exports in one folder.'], formats: HTML_EXPORT, losses: ['Tables become static tables; buttons, formulas and packs do not carry over.'] },
  guide('sharepoint', 'OneDrive and SharePoint pages', 'documents', ['Download the documents or sync the library to your computer.', 'Put them in one folder inside your vault.'], ['Permissions, versions and web parts do not carry over.']),
  guide('libreoffice', 'LibreOffice and OpenDocument', 'documents', ['In LibreOffice, choose File, Save As, and pick Word (.docx). Do this for each document.', 'Put the files in one folder inside your vault.'], ['Page layout does not carry over.'], ['odt', 'open office']),
  md('markdown-folder', 'Any folder of Markdown or text files', 'documents', 'Pick the folder. Nothing needs to be exported.', ['Nothing is rewritten except links and attachments, which are repaired so they still work.'], ['plain text', 'txt', 'md', 'typora', 'notepad']),
  { id: 'html-folder', name: 'Any folder of web pages', group: 'documents', how: 'html', steps: ['Pick the folder of .html files. Nothing needs to be exported.'], formats: HTML_EXPORT, losses: ['Scripts, styling and page layout are dropped; headings, lists, links, tables and images are kept.'], also: ['html', 'web pages', 'saved pages'] },

  guide('day-one', 'Day One', 'journals', ['In Day One, choose File, Export, and pick the Markdown or text option if you have it.', 'If you only have JSON, use the Importer plugin\'s Day One option.'], ['Photos, locations and weather may become text or images; entries become dated notes.'], ['dayone']),
  md('journey', 'Journey', 'journals', 'In Journey, open Settings, then Export, and pick Markdown (or text) with media.', ['Mood and activity tags may need a look.']),
  md('diarium', 'Diarium', 'journals', 'In Diarium, choose Export and pick Markdown (or text).', ['Ratings and trackers may not come across.']),

  { id: 'raindrop', name: 'Raindrop.io', group: 'reading', how: 'html', steps: ['In Raindrop, open Settings, then Export, and choose HTML (the bookmarks file).', 'Save the .html file.'], formats: HTML_EXPORT, losses: ['Saved page copies and highlights stay in Raindrop. You get the links, titles and folders.'], also: ['bookmarks', 'pocket', 'instapaper'] },
  md('readwise', 'Readwise and Reader highlights', 'reading', 'In Readwise, open Export and choose Markdown, or download the full export.', ['The original articles stay in Reader; highlights arrive as notes.'], ['highlights', 'kindle', 'reader']),
];


const OBS = 'https://obsidian.md/help/import';
/** Sources whose steps were compared with current instructions on STEPS_CHECKED_ON. Each replaces the first draft above. */
const REVIEWED: Array<Partial<MigrationSource> & { id: string }> = [
  {
    id: 'notion', how: 'markdown',
    steps: [
      'To export everything: in Notion, open Settings, choose General under Workspace, then Export all workspace content. Notion emails a link that expires after 7 days. Large workspaces can take up to 30 hours.',
      'To export one page instead: open its ••• menu, choose Export, pick Markdown & CSV, and switch on Include subpages.',
      'Download the .zip. On Windows, if the zip will not open, use a tool such as 7-Zip; Notion\'s nested folder names can be too long for Windows Explorer.',
    ],
    formats: 'The .zip Notion gives you, or the unzipped folder',
    losses: ['Databases become a table note plus one note per row, not live databases. If you want databases as Obsidian Bases, use the Importer plugin\'s Notion account route instead (it needs a Notion integration token).', 'Callouts come out as HTML. Relations, rollups, formulas, synced blocks and most embeds do not carry over. Comments and page history stay in Notion.'],
    check: { level: 'official', url: 'https://www.notion.com/help/export-your-content' },
  },
  {
    id: 'onenote', how: 'guide',
    steps: [
      'OneNote has no Markdown export. The Importer plugin reads it two ways. Microsoft account: it signs you in and imports notebooks synced to OneDrive that you own. File import: it reads .onepkg files, which you export from OneNote for Windows (File, Export, Notebook, OneNote Package). The Mac app and the older Windows 10 app cannot export.',
      IMPORTER_STEP,
      USE_FOLDER,
    ],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Notebooks other people shared with you cannot be imported through your account. A work or school account may need your organization to approve access. Locked sections are skipped.', 'Handwriting and ink, free placement on the page, and audio recordings do not carry over cleanly.'],
    check: { level: 'official', url: `${OBS}/onenote` },
  },
  {
    id: 'evernote', how: 'enex',
    steps: [
      'Use Evernote for Mac or Windows. The web app cannot export ENEX.',
      'Go to the Notebooks screen, choose More actions (•••) next to a notebook, then Export Notebook, and pick ENEX. Evernote also exports selected notes (up to 100 at a time).',
      'Do this for each notebook. Keep the .enex files together. To keep a notebook stack as a folder, name its file like Stack1@@@NotebookA.enex.',
    ],
    formats: 'One or more .enex files',
    losses: ['Evernote does not keep tag hierarchy or notebook stacks in the export (see the file-name trick above for stacks).', 'Web clippings can bring clutter. Reminders, sharing, note history and some formatting do not carry over.'],
    check: { level: 'official', url: 'https://help.evernote.com/hc/en-us/articles/209005557-Export-notes-and-notebooks-as-ENEX-or-HTML', note: 'Also compared with Obsidian\'s Evernote guide.' },
  },
  {
    id: 'apple-notes', how: 'guide',
    steps: [
      'Apple Notes has no export of its own. On a Mac, the Importer plugin reads it directly. It does not work from an iPhone or iPad.',
      IMPORTER_STEP,
      'When Importer asks, choose the "group.com.apple.notes" folder so Obsidian can read your notes. Unlock any password-protected notes first; locked notes are skipped.',
      USE_FOLDER,
    ],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Importer handles tables, images, drawings, scans and PDFs. Scans can arrive as several images or as a PDF, depending on how they were made.'],
    check: { level: 'official', url: `${OBS}/apple-notes` },
  },
  {
    id: 'google-keep', how: 'keep',
    steps: ['Go to Google Takeout (takeout.google.com), choose Deselect all, then select only Keep.', 'Choose Next step, then Create export, and download the .zip when it is ready.', 'If you use a work or school account, some data may not be available to download.'],
    formats: 'The Takeout .zip, or the unzipped Keep folder',
    losses: ['Checklists come in as one flat list, because Keep does not export indentation. Reminders and who a note was shared with are not imported.', 'Colors and pinned state are not kept as formatting. Drawings and photos arrive as files next to the note.'],
    check: { level: 'official', url: 'https://support.google.com/keep/answer/10017039', note: 'Also compared with Obsidian\'s Google Keep guide.' },
  },
  {
    id: 'bear', how: 'guide',
    steps: [
      'Bear\'s backup file is what the Importer plugin reads. On a Mac: File, Backup notes, choose a place, then Export notes (a .bear2bk file). On iPhone or iPad: Settings, Advanced, Share Application Data (an ApplicationData.zip).',
      IMPORTER_STEP,
      USE_FOLDER,
    ],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Nested tags and some table formatting may need a look. Sketches do not carry over.'],
    check: { level: 'official', url: `${OBS}/bear` },
  },
  {
    id: 'craft', how: 'markdown',
    steps: ['On a computer, open Craft, go to the Organize or All Documents view, open the three-dot menu, choose Export, and pick Markdown. It may take a while.', 'Save the export somewhere you can find it.'],
    losses: ['Craft uses non-standard syntax for some links; they may need a look after the move.'],
    check: { level: 'official', url: 'https://obsidian.md/help/import/craft' },
  },
  {
    id: 'samsung-notes', how: 'guide',
    steps: [
      'In Samsung Notes, touch and hold a note, select every note you want, tap Save as file, choose Samsung Notes file, and pick a folder. The files end in .sdocx.',
      'Move the files to your computer. If there are many, put them in a .zip; save each Samsung Notes folder\'s notes into a folder of the same name first to keep your folders.',
      IMPORTER_STEP,
      USE_FOLDER,
    ],
    losses: ['Handwriting becomes an image (an SVG) at the end of the note; pen pressure is not kept. Text boxes, placed images and annotated PDFs are not imported. Checklist items arrive unchecked. Text colors and fonts are not kept. Unlock locked notes first.'],
    check: { level: 'official', url: `${OBS}/samsung-notes` },
  },
  {
    id: 'roam', how: 'guide',
    steps: ['In Roam, open More actions (•••) at the top right, choose Export All, set the format to JSON, and export. (Obsidian\'s Importer reads Roam\'s JSON.)', IMPORTER_STEP, USE_FOLDER],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Block references and daily notes are converted by the Importer; check a few pages. Attachments are only downloaded if you switch that option on.'],
    check: { level: 'official', url: `${OBS}/roam` },
  },
  {
    id: 'logseq', how: 'guide',
    steps: ['This works for a file-based Logseq graph (called Logseq OG). Logseq database graphs are not supported yet. Back up your graph first.', 'Find the root folder of your graph. It normally holds folders named pages, journals, assets and logseq.', 'Open the Importer plugin, choose Logseq, and pick that root folder (not pages or journals on their own).', USE_FOLDER],
    formats: 'The folder in your vault where the notes landed',
    losses: ['Whiteboards are not imported. Queries, flashcard scheduling, time tracking and PDF annotations are kept as plain text or left behind. By default, journals follow your Daily notes settings.'],
    check: { level: 'official', url: `${OBS}/logseq` },
  },
  {
    id: 'joplin', how: 'markdown',
    steps: ['On the desktop app, choose File, then Export all, and pick MD - Markdown. Notebooks become folders and notes become .md files, with attachments in a _resources folder.', 'Save the export somewhere you can find it.'],
    losses: ['Tags may not come across in the Markdown export. For a complete backup of everything, also export JEX.', 'Note history and sync settings stay in Joplin.'],
    check: { level: 'community', url: 'https://joplinapp.org/help/apps/import_export', note: 'Menu names come from Joplin forum posts; check your version.' },
  },
  {
    id: 'standard-notes', how: 'markdown',
    steps: ['In Standard Notes, open Preferences, choose Backups, pick the decrypted format under Data Backups, and choose Download Backup.', 'You get a .zip with a backup file and a folder of your notes as individual plain-text files.'],
    losses: ['Attached files are not in the backup zip. Tags and rich text may not carry over; the text files hold the words.'],
    check: { level: 'official', url: 'https://standardnotes.com/help/14/how-do-i-create-and-import-backups-of-my-standard-notes-data', note: 'That help page is several years old; menu names may have moved.' },
  },
  {
    id: 'simplenote', how: 'markdown',
    steps: ['In the web app (app.simplenote.com), open the menu, choose Settings, then the Tools tab, then Export Notes. The desktop app has File, Export Notes. The iPhone app cannot export; use the web app.', 'You get a notes.zip with a JSON file and a folder of plain-text notes.'],
    losses: ['Tags and dates are in the JSON file, not in the text notes. Notes you deleted are included in a trash folder.'],
    check: { level: 'community', url: 'https://simplenote.com/help/', note: 'Steps come from Simplenote forum posts.' },
  },
  {
    id: 'day-one', how: 'markdown',
    steps: ['In Day One on a Mac, iPhone or iPad, export your journal as Plain Text / Markdown (bulk). The web and Windows apps export JSON only, which Marginalia does not read.', 'Save the export. See Day One\'s guide on exporting entries if the menu looks different.'],
    formats: MD_EXPORT,
    losses: ['The bulk text export does not link photos to their entries, even though the zip contains the photos. JSON is the complete record but is not read here.'],
    check: { level: 'official', url: 'https://dayoneapp.com/guides/tips-and-tutorials/exporting-entries/' },
  },
  {
    id: 'dropbox-paper', how: 'markdown',
    steps: ['For one doc: open it, choose the more-options menu, then Export, pick Markdown (.md), and Download.', 'For all your docs: on dropbox.com open Paper, click your avatar at the bottom left, choose the option to download docs you created, pick .md, and Export.'],
    losses: ['Embedded files may export as links. Tables and timelines can look different. Comments and task assignments stay in Paper.'],
    check: { level: 'official', url: 'https://help.dropbox.com/view-edit/paper-export-docs' },
  },
  {
    id: 'confluence', how: 'html',
    steps: ['As a space admin: open the space, go to Space settings, choose Export space, pick HTML, then Full export (or Custom export for chosen pages).', 'Download the .zip when it is ready.'],
    losses: ['The exported pages are not arranged like your page tree; Atlassian says to use the index.html file to see the structure. Macros, history and permissions stay in Confluence.'],
    check: { level: 'official', url: 'https://support.atlassian.com/confluence-cloud/docs/export-content-to-word-pdf-html-and-xml/' },
  },
  {
    id: 'pages', how: 'docx',
    steps: ['On a Mac, open the document and choose File, Export To, then Word. On iPhone or iPad, tap More, then Export, then Word. On iCloud.com, use More, then Download a Copy.', 'Put all the exported files in one folder.'],
    losses: ['Smart annotations do not appear in the Word file. Layout and fonts do not carry over.'],
    check: { level: 'official', url: 'https://support.apple.com/guide/pages/export-to-word-pdf-or-another-file-format-tance1161f26/mac' },
  },
  {
    id: 'google-docs', how: 'docx',
    steps: ['Open the document, choose File, Download, then Microsoft Word (.docx). Repeat for each document, or select several in Google Drive and download them.', 'Put all the files in one folder.'],
    losses: ['Comments, suggestions and version history stay in Google. Complex tables and drawings may look different.'],
    check: { level: 'community', url: 'https://support.google.com/docs/thread/205381468/how-do-i-export-my-google-docs-document-to-microsoft-word?hl=en' },
  },
  {
    id: 'capacities', how: 'markdown',
    steps: ['Use the export option in Capacities to export your space as a .zip of Markdown, CSV and media files. Capacities\' docs do not give a click path, so look for Export in its settings.', 'Save the .zip somewhere you can find it.'],
    losses: ['Object types become folders. Collections can export as CSV with each item as a Markdown file; some embeds flatten.'],
    check: { level: 'official', url: 'https://docs.capacities.io/reference/export', note: 'The menu path was not confirmed.' },
  },
  {
    id: 'anytype', how: 'markdown',
    steps: ['In Anytype, open the space settings and export, choosing Markdown. (Anytype\'s own format is Any-Block, which is not read here.)', 'Save the export somewhere you can find it.'],
    losses: ['Relations and properties you created may not be exported; users report extra clutter files too. Types, sets and live relations do not carry over.'],
    check: { level: 'official', url: 'https://doc.anytype.io/anytype/data/import-and-export', note: 'Community posts describe the limits above.' },
  },
  {
    id: 'upnote', how: 'markdown',
    steps: ['On a Mac, choose File, Export all notes. On Windows, open Settings, General, then Export all notes. Choose Markdown.', 'You get a folder of notes with attachments in a Files folder.'],
    losses: ['Check a few notes: UpNote\'s help does not say that Markdown keeps every detail. Check tags after the move.'],
    check: { level: 'official', url: 'https://help.getupnote.com/import-and-export/export-notes' },
  },
  {
    id: 'notesnook', how: 'markdown',
    steps: ['On desktop or web, open Settings, then Import & export, then Backup & export. Next to Export all notes, choose Markdown (or Markdown + Frontmatter), enter your account password, and save the .zip.', 'Unlock locked notes when asked, or they are left out.'],
    losses: ['Tags and colors may need a look unless you chose the frontmatter option.'],
    check: { level: 'official', url: 'https://help.notesnook.com/export-notes-from-notesnook' },
  },
  {
    id: 'workflowy', how: 'markdown',
    steps: ['In WorkFlowy, hover over a bullet, open its menu, choose Export, and pick Plain text (or OPML). Use Export all in settings for the whole account; it can be slow for large accounts.', 'Copy the result into a text file and save it. Turn on "Completed: Visible" first if you want finished items.'],
    losses: ['One big outline becomes one note.'],
    check: { level: 'official', url: 'https://workflowy.com/help/exporting/' },
  },
  {
    id: 'remnote', how: 'markdown',
    steps: ['In RemNote, open Settings, then Export, choose Markdown, and click Export for everything. For one document, use its … menu and choose Export.', 'Save the export.'],
    losses: ['Images and PDFs are not included in RemNote exports. Flashcards and spaced-repetition history stay in RemNote; only RemNote\'s own format keeps everything.'],
    check: { level: 'official', url: 'https://help.remnote.com/en/articles/7898019-exporting-notes' },
  },
  {
    id: 'ulysses', how: 'markdown',
    steps: ['Select your sheets (hold Shift to select several) and use Export (⇧⌘P on a Mac), then choose Text and pick Markdown, or TextBundle to carry images.', 'To export many sheets as separate files, Ulysses\' own community suggests moving them into an external folder set to Markdown.'],
    losses: ['Ulysses\' own markup for comments, annotations and highlights is not part of standard Markdown and is left out. Sheets marked as material are skipped when exporting several.'],
    check: { level: 'official', url: 'https://help.ulysses.app/en_US/export-publishing/export' },
  },
  {
    id: 'trilium', how: 'markdown',
    steps: ['In Trilium, right-click the note at the top of what you want to export, choose Export, and pick Markdown. You get a .zip whose folders follow the note tree.', 'Open a protected session first if you have protected notes; the export is not encrypted.'],
    losses: ['Attributes and relations need a look. Check to-do items after the move.'],
    check: { level: 'official', url: 'https://docs.triliumnotes.org/user-guide/concepts/import-export' },
  },
];

const OFFICIAL_IMPORTER_EXTRAS: MigrationSource[] = [
  guide('apple-journal', 'Apple Journal', 'journals', ['Apple Journal can be imported with the Importer plugin. Follow Obsidian\'s Apple Journal guide for how to get your entries out.', IMPORTER_STEP], ['Check the guide for what carries over.']),
  guide('airtable', 'Airtable', 'notes', ['Airtable is imported with the Importer plugin through your Airtable account. Follow Obsidian\'s Airtable guide.', IMPORTER_STEP], ['Check the guide for what carries over.']),
  guide('tomboy', 'Tomboy and Gnote', 'notes', ['Find your .note files (Tomboy or Gnote save notes in a notes folder) and import them with the Importer plugin.', IMPORTER_STEP], ['Check the guide for what carries over.'], ['gnote']),
  guide('textbundle', 'TextBundle and TextPack files', 'notes', ['Many Markdown apps export .textbundle or .textpack files. Import them with the Importer plugin.', IMPORTER_STEP], ['Check the guide for what carries over.'], ['textpack']),
];
const IMPORTER_GUIDES: Record<string, string> = { 'apple-journal': 'apple-journal', airtable: 'airtable', tomboy: 'tomboy', textbundle: 'textbundle' };
for (const extra of OFFICIAL_IMPORTER_EXTRAS) extra.check = { level: 'official', url: `${OBS}/${IMPORTER_GUIDES[extra.id]}`, note: 'Listed by Obsidian as an Importer format; this entry only points to its guide.' };
MIGRATION_SOURCES.push(...OFFICIAL_IMPORTER_EXTRAS);
for (const update of REVIEWED) {
  const i = MIGRATION_SOURCES.findIndex((x) => x.id === update.id);
  if (i < 0) throw new Error(`Unknown source ${update.id}`);
  MIGRATION_SOURCES[i] = { ...MIGRATION_SOURCES[i], ...update };
  if (MIGRATION_SOURCES[i].how === 'guide') MIGRATION_SOURCES[i].formats = 'The folder in your vault where the notes landed';
  if (MIGRATION_SOURCES[i].how === 'markdown' && !update.formats) MIGRATION_SOURCES[i].formats = MD_EXPORT;
}

const BY_ID = new Map(MIGRATION_SOURCES.map((s) => [s.id, s]));
export function migrationSource(id: string): MigrationSource | undefined { return BY_ID.get(id); }

/** Sources matching what a person typed, best first. An empty search returns all of them. */
export function searchSources(query: string): MigrationSource[] {
  const q = query.trim().toLowerCase();
  if (!q) return MIGRATION_SOURCES;
  const scored: Array<[number, MigrationSource]> = [];
  for (const source of MIGRATION_SOURCES) {
    const name = source.name.toLowerCase();
    const words = [name, source.id, ...(source.also ?? [])].map((w) => w.toLowerCase());
    let score = 0;
    if (name === q || source.id === q) score = 100;
    else if (name.startsWith(q)) score = 80;
    else if (words.some((w) => w.startsWith(q))) score = 60;
    else if (words.some((w) => w.includes(q))) score = 40;
    if (score) scored.push([score, source]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(([, s]) => s);
}

/** A guess at the source from the names of the files a person picked. Null when it cannot tell. */
export function detectSource(paths: string[]): string | null {
  const lower = paths.map((p) => p.toLowerCase());
  if (!lower.length) return null;
  if (lower.some((p) => p.endsWith('.enex'))) return 'evernote';
  if (lower.some((p) => /(^|\/)keep\/[^/]+\.json$/.test(p))) return 'google-keep';
  if (paths.filter((p) => /\s[0-9a-f]{32}\.(md|csv|html)$/i.test(p)).length >= 2) return 'notion';
  if (lower.some((p) => /(^|\/)journals\/\d{4}_\d{2}_\d{2}\.md$/.test(p))) return 'logseq';
  if (lower.every((p) => p.endsWith('.docx'))) return 'word';
  return null;
}

/** Folder and file names Marginalia creates. Fixed English on purpose: a vault's folder names must not change with the interface language. */
export const FOLDER_NAMES = {
  untitled: 'Untitled', evernote: 'Evernote', keepNote: 'Keep note', topLevel: '(top level)', unsorted: 'Unsorted', undated: 'Undated', otherFiles: 'Other files',
  journal: 'Journal', notes: 'Notes', inbox: '0 Inbox', attachments: 'Attachments', templates: 'Templates', reports: 'Marginalia move reports', imported: 'Imported',
} as const;

export type LayoutStyle = 'keep' | 'by-tag' | 'by-date' | 'para' | 'zettelkasten' | 'moc' | 'johnny-decimal' | 'gtd' | 'hybrid' | 'simple' | 'ai';
export const LAYOUT_STYLES: Array<{ id: LayoutStyle; name: string; blurb: string }> = [
  { id: 'keep', name: 'Keep my folders', blurb: 'Same folders and notebooks as before.' },
  { id: 'simple', name: 'Simple', blurb: 'One Notes folder, plus Journal for dated entries.' },
  { id: 'by-tag', name: 'By topic (tag)', blurb: "A folder for each note's first tag; untagged notes wait in Unsorted." },
  { id: 'by-date', name: 'By year and month', blurb: 'Folders like 2024/05, from when each note was written.' },
  { id: 'para', name: 'Projects, Areas, Resources, Archive', blurb: 'Rough sorting by keywords in the title, folder and tags. What it cannot place waits in Inbox.' },
  { id: 'zettelkasten', name: 'Zettelkasten', blurb: 'Fleeting, Literature, Permanent and Maps, sorted by keywords in the title, folder and tags. What it cannot place waits in 0 Inbox.' },
  { id: 'moc', name: 'Maps of Content', blurb: 'Leaves every note where it is and adds a map note to each folder that links to its notes.' },
  { id: 'johnny-decimal', name: 'Johnny.Decimal areas', blurb: 'Numbered areas such as 10-19 and 20-29, sorted by keywords. You add the numbered categories inside each area.' },
  { id: 'gtd', name: 'Getting Things Done', blurb: 'Inbox, Next actions, Projects, Waiting for, Someday and Reference, sorted by keywords.' },
  { id: 'hybrid', name: 'Hybrid: PARA with maps and daily notes', blurb: 'Inbox, Projects, Areas, Resources, Archives, Daily Notes and Maps of Content, numbered 00 to 07.' },
  { id: 'ai', name: 'Let an AI sort them', blurb: 'An AI model, even one on your own computer, suggests folders and files each note. You see the result before anything moves.' },
];
