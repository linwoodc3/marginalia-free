// Build a private R analysis environment with Miniconda/Anaconda, then pack it
// for installation at another path on the same OS and architecture.
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
if (process.platform === 'win32') throw new Error('The bundled R builder currently supports macOS and Linux. A registered Windows Rscript may still be used separately.');
const output = path.resolve(root, '.marginalia-r');
const archive = path.resolve(root, '.marginalia-r.tar.gz');
const packages = ['r-base=4.4', 'r-ggplot2', 'r-dplyr', 'r-readr', 'conda-pack'];
const conda = [process.env.MARGINALIA_CONDA_PATH, '/opt/anaconda3/bin/conda',
  path.join(os.homedir(), 'miniconda3', 'bin', 'conda'),
  path.join(os.homedir(), 'anaconda3', 'bin', 'conda'), 'conda']
  .filter(Boolean).find((candidate) => candidate === 'conda' || existsSync(candidate));
if (!conda) throw new Error('Miniconda or Anaconda is required to build the R bundle. Set MARGINALIA_CONDA_PATH to its conda executable.');
if (existsSync(output) || existsSync(archive)) throw new Error('An R environment or archive already exists. Move it aside before rebuilding.');

function run(command, args, capture = false) {
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', timeout: 60 * 60 * 1000 });
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? result.stderr ?? result.status}`);
  return result.stdout ?? '';
}

run(conda, ['create', '--prefix', output, '--yes', '--no-default-packages', '--override-channels', '--channel', 'conda-forge', ...packages]);
const executable = path.join(output, 'bin', 'Rscript');
run(executable, ['--vanilla', '-e', 'stopifnot(all(vapply(c("ggplot2", "dplyr", "readr"), requireNamespace, logical(1), quietly=TRUE))); cat(R.version.string, "\\n")']);
writeFileSync(path.join(output, 'R_RUNTIME_LOCK.txt'), run(conda, ['list', '--explicit', '--prefix', output], true));
const pack = path.join(output, 'bin', 'conda-pack');
run(pack, ['--prefix', output, '--output', archive]);
console.log(`Built ${output} and relocatable ${archive}. Run conda-unpack after extracting the archive at its final location.`);
