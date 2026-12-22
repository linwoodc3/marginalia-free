/**
 * Shared by the UI layout checks (check-settings-ui.cjs, check-chat-layout.cjs):
 * Obsidian's API surface with its real DOM structure, Node modules adapted for a
 * browser page, and the layout audit. Both functions run inside the page
 * (page.evaluate), so they must stay self-contained.
 */
/** Obsidian's API surface the settings tab uses, building Obsidian's real DOM structure. */
function installHost() {
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  HTMLElement.prototype.createEl = function (tag, o = {}) {
    const e = document.createElement(tag);
    if (typeof o === 'string') o = { cls: o };
    if (o.cls) e.className = Array.isArray(o.cls) ? o.cls.join(' ') : o.cls;
    if (o.text !== undefined) e.textContent = String(o.text);
    for (const [k, v] of Object.entries(o.attr || {})) e.setAttribute(k, v);
    if (o.href) e.setAttribute('href', o.href);
    if (o.type) e.setAttribute('type', o.type);
    if (o.value !== undefined) e.value = o.value;
    if (o.placeholder) e.setAttribute('placeholder', o.placeholder);
    (o.parent || this).append(e);
    return e;
  };
  HTMLElement.prototype.createSvg = SVGElement.prototype.createSvg = function (tag, o = {}) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(o.attr || {})) e.setAttribute(k, v);
    this.append(e);
    return e;
  };
  SVGElement.prototype.createEl = HTMLElement.prototype.createEl;
  HTMLElement.prototype.createDiv = function (o) { return this.createEl('div', o); };
  HTMLElement.prototype.createSpan = function (o) { return this.createEl('span', o); };
  HTMLElement.prototype.empty = function () { this.replaceChildren(); };
  HTMLElement.prototype.setText = function (t) { this.textContent = t; };
  HTMLElement.prototype.addClass = function (...c) { this.classList.add(...c.flatMap((x) => x.split(' ')).filter(Boolean)); };
  HTMLElement.prototype.addClasses = function (c) { this.addClass(...c); };
  HTMLElement.prototype.removeClass = function (...c) { this.classList.remove(...c); };
  HTMLElement.prototype.toggleClass = function (c, on) { this.classList.toggle(c, on); };
  HTMLElement.prototype.hasClass = function (c) { return this.classList.contains(c); };
  HTMLElement.prototype.hide = function () { this.style.display = 'none'; };
  HTMLElement.prototype.show = function () { this.style.display = ''; };
  HTMLElement.prototype.toggle = function (on) { this.style.display = on ? '' : 'none'; };
  HTMLElement.prototype.setAttr = function (k, v) { this.setAttribute(k, v); };
  HTMLElement.prototype.setAttrs = function (o) { for (const [k, v] of Object.entries(o)) this.setAttribute(k, v); };
  HTMLElement.prototype.onClickEvent = function (fn) { this.addEventListener('click', fn); };
  // Obsidian's globals: detached elements and fragments.
  const scratch = document.createElement('div');
  window.createEl = (tag, o) => { const e = scratch.createEl(tag, o); e.remove(); return e; };
  window.createDiv = (o) => window.createEl('div', o);
  window.createSpan = (o) => window.createEl('span', o);
  window.createFragment = (fn) => { const f = document.createDocumentFragment(); f.createEl = (tag, o) => { const e = window.createEl(tag, o); f.append(e); return e; }; f.createDiv = (o) => f.createEl('div', o); f.createSpan = (o) => f.createEl('span', o); f.appendText = (t) => f.append(t); if (fn) fn(f); return f; };
  DocumentFragment.prototype.appendText = function (t) { this.append(t); };
  HTMLElement.prototype.appendText = function (t) { this.append(t); };

  const component = (inputEl, extra = {}) => {
    const c = { inputEl, setValue: (v) => { if (inputEl.type === 'checkbox') inputEl.checked = !!v; else inputEl.value = v ?? ''; return c; }, getValue: () => inputEl.value, setPlaceholder: (t) => { inputEl.placeholder = t; return c; }, setDisabled: (v) => { inputEl.disabled = v; return c; }, onChange: (fn) => { inputEl.addEventListener('input', () => fn(inputEl.value)); return c; }, then: (fn) => { fn(c); return c; }, ...extra };
    return c;
  };
  class Setting {
    constructor(parent) {
      this.settingEl = parent.createDiv({ cls: 'setting-item' });
      this.infoEl = this.settingEl.createDiv({ cls: 'setting-item-info' });
      this.nameEl = this.infoEl.createDiv({ cls: 'setting-item-name' });
      this.descEl = this.infoEl.createDiv({ cls: 'setting-item-description' });
      this.controlEl = this.settingEl.createDiv({ cls: 'setting-item-control' });
      this.components = [];
    }
    setName(t) { this.nameEl.textContent = typeof t === 'string' ? t : ''; if (t instanceof Node) this.nameEl.append(t); return this; }
    setDesc(t) { this.descEl.textContent = typeof t === 'string' ? t : ''; if (t instanceof Node) this.descEl.append(t); return this; }
    setHeading() { this.settingEl.classList.add('setting-item-heading'); return this; }
    setClass(c) { this.settingEl.classList.add(c); return this; }
    setTooltip(t) { this.settingEl.title = t; return this; }
    setDisabled(v) { this.settingEl.classList.toggle('is-disabled', v); return this; }
    then(fn) { fn(this); return this; }
    addText(fn) { const i = this.controlEl.createEl('input', { type: 'text' }); fn(component(i)); return this; }
    addTextArea(fn) { const i = this.controlEl.createEl('textarea'); fn(component(i)); return this; }
    addSearch(fn) { const w = this.controlEl.createDiv({ cls: 'search-input-container' }); const i = w.createEl('input', { type: 'search' }); fn(component(i)); return this; }
    addDropdown(fn) {
      const s = this.controlEl.createEl('select', { cls: 'dropdown' });
      const c = component(s, { selectEl: s, addOption: (v, t) => { const o = s.createEl('option', { text: t }); o.value = v; return c; }, addOptions: (o) => { for (const [v, t] of Object.entries(o)) c.addOption(v, t); return c; } });
      s.addEventListener('change', () => {});
      fn(c); return this;
    }
    addToggle(fn) {
      const w = this.controlEl.createDiv({ cls: 'checkbox-container' }); const i = w.createEl('input', { type: 'checkbox' });
      const c = component(i, { toggleEl: w, setTooltip: () => c, onChange: (f) => { w.addEventListener('click', () => { i.checked = !i.checked; w.classList.toggle('is-enabled', i.checked); f(i.checked); }); return c; } });
      c.setValue = (v) => { i.checked = !!v; w.classList.toggle('is-enabled', !!v); return c; };
      fn(c); return this;
    }
    addButton(fn) {
      const b = this.controlEl.createEl('button');
      const c = { buttonEl: b, setButtonText: (t) => { b.textContent = t; return c; }, setCta: () => { b.classList.add('mod-cta'); return c; }, removeCta: () => { b.classList.remove('mod-cta'); return c; }, setWarning: () => { b.classList.add('mod-warning'); return c; }, setDisabled: (v) => { b.disabled = v; return c; }, setTooltip: (t) => { b.title = t; return c; }, setIcon: () => c, setClass: (k) => { b.classList.add(k); return c; }, onClick: (f) => { b.onclick = f; return c; }, then: (f) => { f(c); return c; } };
      fn(c); return this;
    }
    addExtraButton(fn) {
      const b = this.controlEl.createDiv({ cls: 'clickable-icon extra-setting-button' }); b.textContent = '⋯';
      const c = { extraSettingsEl: b, setIcon: () => c, setTooltip: (t) => { b.title = t; return c; }, setDisabled: () => c, onClick: (f) => { b.onclick = f; return c; } };
      fn(c); return this;
    }
    addSlider(fn) { const i = this.controlEl.createEl('input', { type: 'range', cls: 'slider' }); fn(component(i, { setLimits: () => c, setDynamicTooltip: () => c })); return this; }
  }
  class PluginSettingTab { constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = el('div'); } }
  class FileSystemAdapter { getBasePath() { return '/vault'; } getName() { return 'QA vault'; } }
  class TAbstractFile {} class TFile extends TAbstractFile {} class TFolder extends TAbstractFile {}
  const reject = () => Promise.reject(Object.assign(new Error('not available in the QA page'), { code: 'ENOENT' }));
  const deep = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' || k === Symbol.toPrimitive || k === Symbol.iterator ? undefined : deep()), apply: () => deep(), construct: () => deep() });
  const posix = {
    sep: '/', delimiter: ':',
    join: (...p) => posix.normalize(p.filter(Boolean).join('/')),
    resolve: (...p) => posix.normalize(p.reduce((a, b) => (b.startsWith('/') ? b : `${a}/${b}`), '/vault')),
    normalize: (p) => { const parts = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') parts.pop(); else parts.push(s); } return (p.startsWith('/') ? '/' : '') + parts.join('/'); },
    basename: (p, ext) => { const b = p.split('/').filter(Boolean).pop() || ''; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; },
    dirname: (p) => p.split('/').slice(0, -1).join('/') || '/',
    extname: (p) => { const b = p.split('/').pop() || ''; const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
    isAbsolute: (p) => p.startsWith('/'),
    relative: (a, b) => (b.startsWith(a + '/') ? b.slice(a.length + 1) : b),
    parse: (p) => ({ base: posix.basename(p), name: posix.basename(p, posix.extname(p)), ext: posix.extname(p), dir: posix.dirname(p) }),
  };
  posix.posix = posix; posix.win32 = posix;
  const fsPromises = new Proxy({}, { get: () => reject });
  const fsSync = new Proxy({ existsSync: () => false, promises: fsPromises, statSync: () => { throw new Error('ENOENT'); }, readdirSync: () => [], readFileSync: () => { throw new Error('ENOENT'); } }, { get: (o, k) => (k in o ? o[k] : () => { throw new Error('not available'); }) });
  const modules = {
    obsidian: new Proxy({ Setting, PluginSettingTab, FileSystemAdapter, TFile, TFolder, TAbstractFile, Notice: class { constructor() {} setMessage() { return this; } hide() {} }, Platform: { isDesktop: true, isMacOS: true, isWin: false, isMobile: false }, setIcon: (e) => { e.textContent = '◆'; }, normalizePath: (p) => p, requestUrl: reject, MarkdownRenderer: { render: async (app, md, target) => { for (const para of String(md).split(/\n\n+/)) target.createEl('p', { text: para }); }, renderMarkdown: async (md, target) => { target.createEl('p', { text: md }); } }, Component: class { load() {} unload() {} addChild(c) { return c; } register() {} registerEvent() {} registerDomEvent() {} }, Modal: class { constructor(app) { this.app = app; this.contentEl = el('div'); this.modalEl = el('div'); } open() {} close() {} }, debounce: (f) => f, moment: () => ({ format: () => '' }) }, { get: (o, k) => (k in o ? o[k] : deep()) }),
    electron: { remote: deep(), shell: { openPath: () => {}, openExternal: () => {}, showItemInFolder: () => {} }, webUtils: { getPathForFile: () => '' }, ipcRenderer: deep() },
    fs: fsSync, 'fs/promises': fsPromises, path: posix,
    os: { homedir: () => '/Users/qa', tmpdir: () => '/tmp', platform: () => 'darwin', EOL: '\n', hostname: () => 'qa', userInfo: () => ({ username: 'qa' }), arch: () => 'arm64', release: () => '25.0.0', cpus: () => [] },
    url: { pathToFileURL: (p) => ({ href: 'file://' + p, toString: () => 'file://' + p }), fileURLToPath: (u) => String(u).replace('file://', ''), URL },
    crypto: { createHash: () => ({ update() { return this; }, digest: () => '0'.repeat(64) }), randomUUID: () => '00000000-0000-0000-0000-000000000000', randomBytes: (n) => ({ toString: () => '0'.repeat(n * 2) }) },
    util: { promisify: () => reject, inspect: (x) => String(x), TextDecoder, TextEncoder },
    events: { EventEmitter: class { on() { return this; } once() { return this; } emit() { return false; } off() { return this; } removeListener() { return this; } } },
    child_process: { execFile: (...a) => { const cb = a.find((x) => typeof x === 'function'); if (cb) setTimeout(() => cb(new Error('not available')), 0); return deep(); }, spawn: () => deep(), exec: (...a) => { const cb = a.find((x) => typeof x === 'function'); if (cb) setTimeout(() => cb(new Error('not available')), 0); return deep(); }, execFileSync: () => { throw new Error('not available'); }, execSync: () => { throw new Error('not available'); }, spawnSync: () => ({ status: 1, stdout: '', stderr: '' }) },
  };
  window.require = (name) => modules[name] ?? deep();
  window.process = { platform: 'darwin', env: {}, arch: 'arm64', versions: { node: '22.0.0', electron: '30.0.0' }, cwd: () => '/vault', execPath: '/usr/local/bin/node', pid: 1, on: () => {} };
  window.Buffer = window.Buffer || { from: (s) => new TextEncoder().encode(String(s)), isBuffer: () => false };
  window.global = window;
}

/** Everything that overlaps or runs outside its container, as readable lines. */
function audit() {
  const host = document.getElementById('host');
  const box = host.getBoundingClientRect();
  const out = [];
  const name = (e) => {
    const cls = (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    const text = (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const section = e.closest('details')?.querySelector('summary h3')?.textContent || 'top';
    return `[${section}] <${e.tagName.toLowerCase()}${cls}> "${text}"`;
  };
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  // The watermark's SVG deliberately extends inside its clipped, aria-hidden wrapper.
  // Audit the wrapper, but do not treat the decorative glyph as user text.
  const all = [...host.querySelectorAll('*')].filter((e) => visible(e) && !e.parentElement?.closest('.marginalia-chat-empty-watermark'));
  for (const e of all) {
    const r = e.getBoundingClientRect();
    if (r.right > box.right + 1 || r.left < box.left - 1) out.push(`outside the settings panel by ${Math.round(Math.max(r.right - box.right, box.left - r.left))}px: ${name(e)}`);
    const s = getComputedStyle(e);
    const clips = /(hidden|clip)/.test(s.overflowX);
    if (e.children.length === 0 && (e.textContent || '').trim() && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && s.textOverflow !== 'ellipsis' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)) {
      out.push(`${clips ? 'text cut off' : 'text runs past its box'} (${e.scrollWidth - e.clientWidth}px): ${name(e)}`);
    }
    const parent = e.parentElement;
    if (parent && parent !== host && visible(parent) && getComputedStyle(parent).overflowX === 'visible' && !['absolute', 'fixed'].includes(s.position) && e.tagName !== 'OPTION') {
      const p = parent.getBoundingClientRect();
      if (r.right > p.right + 2 && r.width > 4) out.push(`sticks out of its container by ${Math.round(r.right - p.right)}px: ${name(e)} in ${name(parent)}`);
    }
  }
  // Squeezed: words forced into a sliver (a column under ~9 characters wide holding several lines).
  for (const e of all) {
    if (!e.textContent.trim() || e.children.length > 2 || ['BUTTON', 'OPTION', 'SVG'].includes(e.tagName)) continue;
    const r = e.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(e).lineHeight) || 18;
    if (r.width < 72 && r.height > lh * 3.2 && (e.textContent.trim().length > 12)) out.push(`squeezed into ${Math.round(r.width)}px: ${name(e)}`);
  }
  // A setting's words and its controls must not sit on top of each other.
  for (const item of host.querySelectorAll('.setting-item')) {
    const info = item.querySelector(':scope > .setting-item-info'); const control = item.querySelector(':scope > .setting-item-control');
    if (!info || !control || !visible(info) || !visible(control) || !control.children.length) continue;
    const a = info.getBoundingClientRect(); const b = control.getBoundingClientRect();
    const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
    if (overlap) out.push(`words and controls overlap: ${name(info)}`);
    const kids = [...control.children].filter(visible);
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const x = kids[i].getBoundingClientRect(); const y = kids[j].getBoundingClientRect();
      if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) out.push(`controls overlap each other: ${name(kids[i])} and ${name(kids[j])}`);
    }
  }
  return [...new Set(out)];
}

module.exports = { installHost, audit };
