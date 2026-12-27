import { activeToolHost } from './toolHost';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { findExecutable, isolatedPythonEnv } from './runtimeDetector';
import { parse } from 'yaml';
import analysisPackages from './analysisPackages.json';
import { describeRRuntime } from './rRuntimeProbe';

export interface DeterministicAnalysisDescriptor {
  mcpServerPath: string;
  mcpServerInstalled: boolean;
  runtimeAvailable: boolean;
  pythonPath: string;
  pythonInstalled: boolean;
  pythonVersion: string | null;
  packages: Record<string, string | null>;
  /** Where pythonPath came from — surfaced in guidance so a manifest error doesn't silently fall back unnoticed. */
  pythonSource: 'manifest' | 'bundled';
  /** Non-null only when a manifest file existed but failed to parse or its executable doesn't exist — the bundled path is still tried, but the user should know their manifest was ignored. */
  manifestError: string | null;
  /** Extra sandbox read-paths the manifest asked for, beyond the interpreter's own install prefix (which is always allowed automatically). */
  manifestReadPaths: string[];
  rAvailable: boolean;
  rPath: string | null;
}

export const ANALYSIS_RUNTIME_MANIFEST_FILENAME = 'analysis-runtime.yaml';

interface AnalysisRuntimeManifest {
  /** Absent when the file registers R only. */
  pythonExecutable?: string;
  rExecutable?: string;
  readPaths: string[];
  nodeExecutable?: string;
  srtWinPath?: string;
}

/**
 * A validated YAML manifest names a custom runtime without needing shell
 * environment variables, which GUI-launched Obsidian may not inherit.
 * YAML parsing preserves # characters and Unicode in quoted paths.
 */
function parseAnalysisRuntimeManifest(raw: string, manifestPath: string): AnalysisRuntimeManifest {
  const data = parse(raw) as Record<string, unknown> | null;
  const named = (key: string) => { const value = data?.[key]; return typeof value === 'string' && value.trim() !== ''; };
  if (!data || (!named('python_executable') && !named('r_executable'))) {
    throw new Error(`${manifestPath} has no "python_executable" or "r_executable" key`);
  }
  if (data.read_paths !== undefined && (!Array.isArray(data.read_paths) || data.read_paths.some((p: unknown) => typeof p !== 'string'))) {
    throw new Error(`${manifestPath}: "read_paths" must be a list of paths`);
  }
  for (const key of ['python_executable', 'r_executable', 'node_executable', 'srt_win_path']) {
    if (data[key] !== undefined && (typeof data[key] !== 'string' || !(data[key]).trim())) {
      throw new Error(`${manifestPath}: "${key}" must be a path`);
    }
  }
  return {
    ...(named('python_executable') ? { pythonExecutable: (data.python_executable as string).trim() } : {}),
    ...(named('r_executable') ? { rExecutable: (data.r_executable as string).trim() } : {}),
    readPaths: (data.read_paths ?? []) as string[],
    ...(data.node_executable ? { nodeExecutable: (data.node_executable as string).trim() } : {}),
    ...(data.srt_win_path ? { srtWinPath: (data.srt_win_path as string).trim() } : {}),
  };
}

/**
 * Reads `<pluginDir>/analysis-runtime.yaml` when present. Returns null (not
 * an error) when the file just doesn't exist — that's the common case, not
 * a failure. A file that exists but is malformed DOES throw, so the caller
 * can surface that distinctly from "no manifest at all" rather than
 * silently falling back and leaving the user wondering why their custom
 * runtime was ignored.
 */
export function readAnalysisRuntimeManifest(pluginDir: string): AnalysisRuntimeManifest | null {
  const manifestPath = path.join(pluginDir, ANALYSIS_RUNTIME_MANIFEST_FILENAME);
  if (!existsSync(manifestPath)) return null;
  const raw = readFileSync(manifestPath, 'utf8');
  const manifest = parseAnalysisRuntimeManifest(raw, manifestPath);
  const resolve = (p: string) => (path.isAbsolute(p) ? p : path.join(pluginDir, p));
  return {
    ...(manifest.pythonExecutable ? { pythonExecutable: resolve(manifest.pythonExecutable) } : {}),
    ...(manifest.rExecutable ? { rExecutable: resolve(manifest.rExecutable) } : {}),
    readPaths: manifest.readPaths.map((p) => (path.isAbsolute(p) ? p : path.join(pluginDir, p))),
    ...(manifest.nodeExecutable ? { nodeExecutable: path.resolve(pluginDir, manifest.nodeExecutable) } : {}),
    ...(manifest.srtWinPath ? { srtWinPath: path.resolve(pluginDir, manifest.srtWinPath) } : {}),
  };
}

/** Use a portable Node from the runtime manifest, or the detected desktop installation. */
export function analysisNodeExecutable(pluginDir: string): string | null {
  let manifest: AnalysisRuntimeManifest | null = null;
  try { manifest = readAnalysisRuntimeManifest(pluginDir); } catch { /* Descriptor reports malformed manifests. */ }
  if (manifest?.nodeExecutable) {
    const node = findExecutable('node', manifest.nodeExecutable);
    if (!node) throw new Error(`Node.js is missing at ${manifest.nodeExecutable}. Correct node_executable in analysis-runtime.yaml.`);
    return node;
  }
  return findExecutable('node');
}

// Same list the deep check (analysisRuntime.ts) and the setup script use.
// At session start only versions are read: importing scipy/statsmodels/
// matplotlib takes seconds and this runs on Obsidian's UI thread. The
// import check runs on demand via marginalia_analysis_runtime_info.
const CORE_PACKAGES = analysisPackages.packages.map((p) => p.name);

export function localAnalysisPythonPath(pluginDir: string): string {
  return process.platform === 'win32'
    ? path.join(pluginDir, '.marginalia-python', 'python.exe')
    : path.join(pluginDir, '.marginalia-python', 'bin', 'python');
}

function emptyPackages(): Record<string, string | null> {
  return Object.fromEntries(CORE_PACKAGES.map((p) => [p, null]));
}

export function describeDeterministicAnalysis(pluginDir: string): DeterministicAnalysisDescriptor {
  const mcpServerPath = path.join(pluginDir, 'marginalia-analysis-mcp.cjs');
  const mcpServerInstalled = existsSync(mcpServerPath);
  let registeredR: string | undefined;
  try { registeredR = readAnalysisRuntimeManifest(pluginDir)?.rExecutable; } catch { /* reported below as manifestError */ }
  const r = describeRRuntime(registeredR ?? path.join(pluginDir, '.marginalia-r', 'bin', process.platform === 'win32' ? 'Rscript.exe' : 'Rscript'));

  // A hand-registered runtime (analysis-runtime.yaml) takes priority over
  // the bundled .marginalia-python — it exists specifically so a user can
  // point at Python they built or already had, without needing the
  // conda-based setup script. A manifest that fails to parse, or whose
  // executable doesn't exist, still falls back to the bundled path rather
  // than going straight to "unavailable" — but manifestError is set either
  // way, so the guidance can tell the user their manifest was ignored
  // instead of silently doing something they didn't ask for.
  let pythonPath = localAnalysisPythonPath(pluginDir);
  let pythonSource: 'manifest' | 'bundled' = 'bundled';
  let manifestError: string | null = null;
  let manifestReadPaths: string[] = [];
  try {
    const manifest = readAnalysisRuntimeManifest(pluginDir);
    if (manifest?.pythonExecutable) {
      if (existsSync(manifest.pythonExecutable)) {
        pythonPath = manifest.pythonExecutable;
        pythonSource = 'manifest';
        manifestReadPaths = manifest.readPaths;
      } else {
        manifestError = `${ANALYSIS_RUNTIME_MANIFEST_FILENAME} points at "${manifest.pythonExecutable}", which does not exist`;
      }
    }
  } catch (err) {
    manifestError = (err as Error).message;
  }

  const base = { mcpServerPath, mcpServerInstalled, pythonPath, pythonSource, manifestError, manifestReadPaths, rAvailable: r.available, rPath: r.executablePath };

  if (!existsSync(pythonPath)) {
    return { ...base, runtimeAvailable: false, pythonInstalled: false, pythonVersion: null, packages: emptyPackages() };
  }

  const script = [
    'import importlib.metadata, json, sys',
    `packages = ${JSON.stringify(CORE_PACKAGES)}`,
    'versions = {}',
    'for package in packages:',
    '    try:',
    '        versions[package] = importlib.metadata.version(package)',
    '    except importlib.metadata.PackageNotFoundError:',
    '        versions[package] = None',
    'print(json.dumps({"pythonVersion": sys.version.split()[0], "packages": versions}, sort_keys=True))',
  ].join('\n');

  // A Python installed a moment ago starts slowly (cold disk cache; on Windows the antivirus scans each file on
  // first use), so a short timeout reported a working install as missing. Allow 30 s, and try once more.
  const runProbe = () => spawnSync(pythonPath, ['-c', script], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    env: isolatedPythonEnv(),
  });
  let probe = runProbe();
  if (probe.error || probe.status !== 0) probe = runProbe();
  if (probe.error || probe.status !== 0) {
    return { ...base, runtimeAvailable: false, pythonInstalled: true, pythonVersion: null, packages: emptyPackages() };
  }

  try {
    const parsed = JSON.parse(probe.stdout.trim()) as { pythonVersion?: unknown; packages?: Record<string, unknown> };
    return {
      ...base,
      runtimeAvailable: mcpServerInstalled,
      pythonInstalled: true,
      pythonVersion: typeof parsed.pythonVersion === 'string' ? parsed.pythonVersion : null,
      packages: Object.fromEntries(
        CORE_PACKAGES.map((p) => [p, typeof parsed.packages?.[p] === 'string' ? parsed.packages[p] : null]),
      ),
    };
  } catch {
    return { ...base, runtimeAvailable: false, pythonInstalled: true, pythonVersion: null, packages: emptyPackages() };
  }
}

/**
 * Marginalia's tool server runs on Node: Obsidian's own, through the tool host
 * (toolHost.ts), or an installed Node.js. Python only backs the analysis and
 * file tools, so without Python the server is still registered for reading
 * files, the forum, team journal, work habits, About me, reports and SQLite.
 */
export function agentToolServerPath(descriptor: DeterministicAnalysisDescriptor): string | undefined {
  if (descriptor.runtimeAvailable) return descriptor.mcpServerPath;
  if (!descriptor.mcpServerInstalled) return undefined;
  if (activeToolHost()?.ready) return descriptor.mcpServerPath;
  try {
    return analysisNodeExecutable(path.dirname(descriptor.mcpServerPath)) ? descriptor.mcpServerPath : undefined;
  } catch {
    return undefined;
  }
}

/**
 * How agents use the forum: coordination, strict sourcing and the discovery
 * loop. Its own on-demand guide ("forum"), so a research or debate job gets it
 * whether or not it analyzes data. Helper agents never see the chat's
 * instructions, so it tells the main agent to hand them what they need.
 */
export const FORUM_GUIDANCE =
    '- To show the person the forum, call `marginalia_forum_view` and end with its `show` block; `marginalia_forum_verify` checks the record for changes.\n' +
    '- The agent forum is where Marginalia agents coordinate any larger job: read it (`marginalia_forum_read`) before starting or joining one, and load the agent-forum skill before posting (every post needs a plain title; posts are never edited or deleted; Marginalia records your model, this conversation and a hash); post findings and results with refs; ' +
    'review, comment on and challenge other agents\' posts, and respond to challenges with evidence; claim a task (`marginalia_forum_update`) before doing it, and resolve questions and challenges when settled. ' +
    'Forum posts are what other agents reported, not verified evidence. Strict sourcing applies to any research on the forum: a finding, result or answer is established only when ' +
    '`marginalia_forum_read` with sourceStatus shows it verified, meaning two helper agents, each in its own session and not the one that posted it, re-opened every ref and recorded `marginalia_forum_check_source` supports with the exact words. ' +
    'Check sources by reading them yourself, never from the claim\'s summary; present anything not verified as a lead with its status, and never upgrade it in your own words.\n' +
    '- Discovery (research where something new may turn up, with helper agents): (1) each helper first posts its own answer as a `baseline`, before reading other work; ' +
    '(2) give one helper only the job of discovering: a hypothesis for what nobody asked (a pattern, a group that behaves differently, a number that does not add up), with the words that prompted it; ' +
    '(3) helpers investigate a hypothesis with findings replying to it (relation tests), each checked by two other sessions; (4) a judge closes each round with a judgment on the hypothesis; ' +
    '(5) call `marginalia_forum_read` with research and the job\'s topic, and do what `next` says (continue, judge or stop) for each hypothesis; never go past a stop. ' +
    'Report only `newFindings` as discoveries, each with its lineage (how it emerged); everything else is confirmation or a lead.\n' +
    '- In your answer, cite the forum post behind each statement you take from the forum, like [p-1a2b3c4d5e], and state a claim as fact only when it is verified; say "not verified" for the rest. ' +
    'Marginalia checks every cited post against the forum and shows the person which statements go beyond it.\n' +
    '- Helper agents do not see these instructions, only your task prompt and the tools\' own descriptions. In each helper\'s prompt, name the job\'s forum topic, its one role (first answer, discoverer, investigator, checker or judge) and the steps for that role from this guide, and tell it to sign with that role name.\n';

export function deterministicAnalysisGuidance(descriptor: DeterministicAnalysisDescriptor): string {
  const manifestNote = descriptor.manifestError ? `- Note: ${descriptor.manifestError} (ignored; checked the bundled runtime instead).\n` : '';

  if (!descriptor.runtimeAvailable) {
    const rUsable = descriptor.rAvailable && !!agentToolServerPath(descriptor);
    const reasons = [
      descriptor.mcpServerInstalled ? '' : `MCP server bundle missing at ${descriptor.mcpServerPath}`,
      descriptor.pythonInstalled ? '' : `analysis Python missing at ${descriptor.pythonPath}`,
      descriptor.pythonInstalled && !descriptor.pythonVersion ? `analysis Python could not be probed at ${descriptor.pythonPath}` : '',
    ].filter(Boolean);
    return (
      (rUsable ? 'R analysis is available; Python analysis is not.\n' : 'Deterministic analysis runtime (Python or R) is not available for this session.\n') +
      manifestNote +
      `- Python status: ${reasons.length ? reasons.join('; ') : 'unavailable'}.\n` +
      (rUsable
        ? '- Use `marginalia_run_r` for R work. Python tools are unavailable in this session.\n'
        : '- Use analysis tools only when they appear in the tool list. For Python, run `npm run setup:analysis-python` or register a runtime in analysis-runtime.yaml. For R, run `npm run setup:analysis-r`.\n') +
      (agentToolServerPath(descriptor)
        ? '- Without Python, these Marginalia tools still work: `marginalia_read_file` (Word, PDF, Excel, PowerPoint, email, images), `marginalia_about_me_read`, `marginalia_about_me_save`, `marginalia_about_me_forget`, `marginalia_forum_read`, `marginalia_forum_post`, `marginalia_forum_check_source`, `marginalia_forum_update`, `marginalia_forum_view`, `marginalia_forum_verify`, `marginalia_conversation_history`, `marginalia_chat_day`, `marginalia_load_guide`, `marginalia_team_journal`, `marginalia_year_notes`, `marginalia_work_habits`, `marginalia_make_report`, `marginalia_make_movie`, `marginalia_make_evidence_explorer`, `marginalia_image_info`, `marginalia_query_database`, `marginalia_chart_patterns`.'
        : `- The tool server cannot start (${descriptor.mcpServerInstalled ? 'Node.js was not found' : 'its bundle is missing; run npm run build'}), so no Marginalia tools are registered; what was learned about them is still in your instructions.`)
    );
  }

  const packageSummary = Object.entries(descriptor.packages)
    .map(([name, version]) => `${name}${version ? ` ${version}` : ' NOT installed'}`)
    .join(', ');

  return (
    'Deterministic analysis runtime, detected and registered at session start.\n' +
    manifestNote +
    `- MCP server: ${descriptor.mcpServerPath}\n` +
    '- Analysis tools: `marginalia_run_python` for Python; `marginalia_run_r` for R only when listed. Use the person’s requested language when available. `marginalia_analysis_runtime_info` reports both. File tools: ' +
    '`marginalia_describe_data`, `marginalia_docx_revisions`, `marginalia_extract_images`, `marginalia_chart_data`, ' +
    '`marginalia_pdf_tables`, `marginalia_pdf_pages`, `marginalia_pdf_review`, `marginalia_html_page`, `marginalia_make_report`, `marginalia_make_movie`, `marginalia_make_evidence_explorer`, `marginalia_image_info`, `marginalia_query_database`, `marginalia_forum_read`, `marginalia_forum_post`, `marginalia_forum_check_source`, `marginalia_forum_update`, `marginalia_forum_view`, `marginalia_forum_verify`, `marginalia_conversation_history`, `marginalia_chat_day`, `marginalia_load_guide`, `marginalia_chart_patterns`, `marginalia_about_me_read`, `marginalia_about_me_save`, `marginalia_about_me_forget`.\n' +
    '- Videos, movies, animated tutorials and walkthroughs (interactive or MP4), including maps, charts, scrollytelling, illustrations and 3D aerial views: load the video-creation skill and use `marginalia_make_movie` with a scene spec. Follow the person’s requested content and style, and revise the same project from feedback. The native scene spec contains data, not executable movie code.\n' +
    '- Evidence ledgers, competing hypotheses and cross-source checks: write the skill\'s JSON record and pass it to `marginalia_make_evidence_explorer`, so the reader can switch sources off and see what changes; never hand-write the explorer page.\n' +
    '- Report look: when the person mentions the SWD or Storytelling with Data gallery, or a pattern by name, call `marginalia_chart_patterns` and pick the pattern from it (say which and why); otherwise follow its house rules, which come from the report scaffold. ' +
    'Use a `table` block for exact values (focusRow, foot, barColumn) and a `matrix` block for options against the same criteria.\n' +
    '- Structured state that must last (obligations, logs, records you keep adding to or update) belongs in a SQLite file in the vault, not JSON or Markdown tables: ' +
    'read it with `marginalia_query_database` (no sql first, to see tables), and change it only with `marginalia_run_python` plus `databases`, using Python\'s sqlite3. ' +
    'Report the per-database status the tool returns; a `conflict` means nothing was written. Only `created` or `committed` means the change is saved.\n' +
    `- Python (${descriptor.pythonSource === 'manifest' ? 'hand-registered via ' + ANALYSIS_RUNTIME_MANIFEST_FILENAME : 'bundled'}): ` +
    `${descriptor.pythonInstalled ? 'available' : 'NOT available'} at ${descriptor.pythonPath}` +
    `${descriptor.pythonVersion ? ` (Python ${descriptor.pythonVersion})` : ''}\n` +
    `- R: ${descriptor.rAvailable ? `available at ${descriptor.rPath}` : 'not installed; npm run setup:analysis-r builds a private basic R stack'}\n` +
    `- Core packages: ${packageSummary}\n` +
    '- For deterministic work, use these tools before shell, Node, ad hoc scripts, or mental math. This includes spreadsheet ' +
    'analysis, statistics, graph/network analysis, file inspection that needs Python libraries, and artifact generation.\n' +
    '- For CSV/Excel, start with `marginalia_describe_data`; `marginalia_analyze_data` is only a quick column and type count. Use `marginalia_run_python` for arbitrary analysis code; ' +
    'it runs with basename-only input copy-in, no network, scratch-only writes, and trusted copy-out from `output/`. ' +
    'Use `marginalia_analysis_runtime_info` whenever you need to re-check exact paths or package versions; it also imports ' +
    'each package and reports any that are installed but broken.\n' +
    '- File tools read what a file actually contains; use them instead of guessing from a rendering or plain text: ' +
    'data files -> `marginalia_describe_data` (first, whenever data is shared); who changed what in a .docx -> `marginalia_docx_revisions`; ' +
    'images, alt text or photo metadata -> `marginalia_extract_images`; numbers behind a chart -> `marginalia_chart_data` ' +
    '(never estimate values from a picture of a chart); PDF tables -> `marginalia_pdf_tables`; scanned PDF pages or figures -> ' +
    '`marginalia_pdf_pages`, then read the images; PDF comments -> `marginalia_pdf_review`; saved web pages and citing them -> `marginalia_html_page`.\n' +
    '- Choose reports and artifacts from the user\'s question. For describing data, pass `outputDir` (for example `Reports`) to ' +
    '`marginalia_describe_data` so its distributions, category counts, date timelines, missing-value charts and summary.xlsx are saved. ' +
    'A profile describes the file; it does not answer every analytical question. For a specific question, compute the relevant ' +
    'aggregates or comparisons with `marginalia_run_python`, then use `marginalia_make_report` with a structured ReportSpec ' +
    '(title, source, optional subtitle/glance/checks, and blocks). Choose figures that answer the question: trends over time, ' +
    'ranked category comparisons, distributions or relationships as appropriate; use a table or note when a chart would mislead. ' +
    'Use figure blocks with spec.type `auto` and a shape intent, or an explicit supported chart type. Include units, dates, ' +
    'source/sheet names and material limits; use actual computed data, never invented values. Save useful supporting data ' +
    'through Python output/ copy-out. Link the question-specific report as the main artifact and the profile as supporting detail. ' +
    'Do not substitute a conformance/inquiry/execution findings report for a data description or analytical report. ' +
    'In Read Only mode, explain that saving artifacts requires a writable mode and provide the analysis in chat.\n' +
    '- Review coordination results belong in a persistent artifact when requested, not only chat. Save a question-relevant report with ' +
    '`marginalia_make_report`: title, source, and blocks using `kind` (not `type`). Use {kind:"section",heading:"Unresolved decisions",blocks:[{kind:"note",text:"..."}]} ' +
    'and {kind:"table",columns:[{key:"reviewer",label:"Reviewer"},{key:"comment",label:"Exact comment"},{key:"status",label:"Disposition"}],rows:[...]} ' +
    'for exact review rows. Preserve source/location and reviewer attribution; distinguish author decisions from pending proposals. ' +
    'Preferred review-report style: organize around the substantive tensions or decisions. For each issue, show the relevant manuscript excerpt ' +
    'with its location, a concise explanation, direct reviewer quotes with reviewer/source name and comment ID beside each quote, ' +
    'then a separately labeled proposed resolution and rationale. Quote only text verified in the supplied source; preserve its wording, ' +
    'mark omissions, and label paraphrases rather than putting them in quotation marks. Keep quotes next to the claim they support, ' +
    'include source file/version and location where available, and link underlying sources so readers can check them. ' +
    'Do not invent attribution, comment IDs or source locations. Label simulated reviewers and simulation results explicitly; ' +
    'do not imply that a named publication actually reviewed the work. Keep proposed resolutions separate from author-approved decisions. ' +
    'Lead with useful coverage/status, then issues and evidence, with the exact review matrix available as supporting detail. ' +
    'Include coverage uncertainty, conflicts, remaining actions and source references as relevant. Add visuals only when they clarify the actual review. ' +
    'If report validation fails, correct the indicated field and retry saving the same findings; a failed save is not a completed artifact. ' +
    'Do not substitute conformance/test results for the review report. Link the saved report path after success.\n' +
    '- Build each issue as one `issue` block: {kind:"issue",heading,tags:[reviewer names],status:"Pending decision",alert:true when it needs the author,' +
    'excerpt:{text,where},explanation,quotes:[{text,cite:"Reviewer",ref:"C-013",where:"file, location",href:"relative/path"}],' +
    'resolution:{text,rationale},decision:"Pending author decision" or the recorded decision}. Put source files in a `links` block ' +
    'and the exact matrix in a `table` inside {kind:"details",summary:"Show the full review matrix",blocks:[...]}. Mark only the first issue open:true.\n' +
    '- A paper or manuscript review (the user asks you to review, critique or referee a paper, article, report or draft) also gets a saved ' +
    'report when the user asks for one or the review covers more than a few points. Use the same issue layout: lead with an overall assessment ' +
    'and glance counts (issues by severity), then one issue per substantive concern ordered by severity, each with the exact passage and its ' +
    'page/section/paragraph, the problem, supporting quotes from the paper itself or other sources (cite "This paper" with its location), and a ' +
    'separately labelled suggested revision whose decision stays with the author. End with strengths worth keeping, minor points in details, ' +
    'and the sources checked. Severity, missing locations and unverified claims must be stated plainly, never invented.\n' +
    '- When the user would benefit from seeing the result, pass `outputDir` (a vault folder) so the tool saves a report page, ' +
    'then give the user the `report` path to open. Lead your answer with the tool\'s most important finding, and say plainly when ' +
    'a failure is the file\'s problem (`problemWith: file`) rather than Marginalia\'s.'
  );
}

// Native Year Notes requires no Python; see yearNotesTool.ts and the suite's year-notes-native reference.
