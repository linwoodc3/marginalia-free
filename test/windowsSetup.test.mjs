// The Windows setup (deploy/windows/make_windows_setup.py writes setup-marginalia[.]ps1):
// it parses, and its "where does this program come from" logic picks what the person gave.
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const win = process.platform === 'win32';
const out = await mkdtemp(path.join(tmpdir(), 'marginalia-windows-setup-'));
test.after(() => rm(out, { recursive: true, force: true }));
execFileSync(win ? 'python' : 'python3', [path.resolve('deploy/windows/make_windows_setup.py'), '--out', out]);
const setup = path.join(out, 'setup-marginalia.ps1');
const text = await readFile(setup, 'utf8');

test('setup offers paths, installers and Software Center for Node.js, Obsidian, Python and R', () => {
  for (const name of ['NodePath', 'NodeInstaller', 'ObsidianPath', 'ObsidianInstaller', 'PythonPath', 'RPath', 'NoSoftwareCenter']) {
    assert.match(text, new RegExp(`\\[string\\]\\$${name}|\\[switch\\]\\$${name}`), `-${name} is a parameter`);
    assert.match(text, new RegExp(`\\.PARAMETER ${name}\\n`), `-${name} is documented`);
  }
  assert.match(text, /root\\ccm\\ClientSDK/, 'Software Center is read through the Configuration Manager client');
  assert.match(text, /'--python-path'/);
  assert.match(text, /'--r-path'/);
  assert.doesNotMatch(text, /msiexec\.exe' -ArgumentList @\('\/i', "`"\$msiPath`"", '\/quiet'/, 'Node.js no longer needs the computer-wide installer');
});

const ps = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { encoding: 'utf8' });

test('every generated PowerShell file parses', { skip: !win }, async () => {
  for (const name of ['setup-marginalia.ps1', 'install-marginalia.ps1']) {
    const check = path.join(out, `parse-${name}`);
    await writeFile(check, `$t = $null; $e = $null; [System.Management.Automation.Language.Parser]::ParseFile('${path.join(out, name)}', [ref]$t, [ref]$e) | Out-Null\nif ($e.Count) { $e | ForEach-Object { Write-Output $_.ToString() }; exit 1 }\n'parsed'\n`);
    assert.match(ps(check), /parsed/, name);
  }
});

test('a path the person gives wins; otherwise the default is the download, or Software Center when it lists the program', { skip: !win }, async () => {
  const harness = path.join(out, 'harness.ps1');
  await writeFile(harness, `
$ErrorActionPreference = 'Stop'
$Yes = $true; $NoSoftwareCenter = $false; $SkipPrereqs = $false
$t = $null; $e = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${setup}', [ref]$t, [ref]$e)
foreach ($f in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) { . ([scriptblock]::Create($f.Extent.Text)) }
function Write-Host { }
$common = @{ Name = 'Thing'; Find = { $null }; UsePath = { param($p) "path:$p" }; UseInstaller = { param($f) "installer:$f" }; Download = { 'downloaded' }; DownloadText = 'x' }
$given = Resolve-Program @common -GivenPath 'C:\\Tools\\thing'
$downloaded = Resolve-Program @common
$script:SoftwareCenterApps = @([pscustomobject]@{ Name = 'Thing 2.0'; Id = 'ScopeId_1/Application_1'; Revision = '1'; IsMachineTarget = $true; InstallState = 'NotInstalled' })
$picked = (Find-SoftwareCenterApp '^Thing').Name
$already = $common.Clone(); $already.Find = { 'already' }
$found = Resolve-Program @already
"$given|$downloaded|$picked|$found"
`);
  assert.equal(ps(harness).trim().split(/\r?\n/).pop(), 'path:C:\\Tools\\thing|downloaded|Thing 2.0|already');
});
