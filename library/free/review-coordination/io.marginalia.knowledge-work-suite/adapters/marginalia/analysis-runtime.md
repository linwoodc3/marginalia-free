# Marginalia Analysis Runtime Adapter

Portable capability ID: `analysis-runtime`. Current implementation lives in `src/agent/analysisRuntime.ts`, `analysisRuntimeDescriptor.ts`, `analysisMcpServer.ts`, and `runtimeDetector.ts`. Core plugins must not reference those paths directly.

## MCP surfaces
- `analysis_runtime_info`: Python and R availability, executable paths, and runtime details.
- `analyze_data`: profile a vault-relative CSV/table before arbitrary Python.
- `run_python`: run Python with copied-in files and copy successful outputs back to a vault-relative output directory.
  With `databases`, listed vault SQLite files are copied in writable and, after exit 0, written back atomically only if unchanged in the vault meanwhile; each reports `unchanged`, `created`, `committed`, `conflict` or `invalid`.
- `run_r`: run R code with the same copied inputs, offline sandbox, and successful output copy-out. It is listed only when Rscript passes a runtime probe. It does not accept `databases`.
- `query_database`: list a vault SQLite file's tables, views and columns, or run one query on an in-memory copy (cannot change the file).
- `forum_read`, `forum_post`, `forum_check_source`, `forum_update`: the vault's agent forum (`agent-forum` capability). `forum_check_source` records an independent re-read of a claim's source; `forum_read` with `sourceStatus` shows which claims are verified (strict sourcing, `references/capability-contract.md`).

Underlying result: `stdout`, `stderr`, `exitCode`, `outputFiles`.

## Interpreter discovery
Python uses the configured or bundled Marginalia interpreter. R uses `MARGINALIA_ANALYSIS_R_PATH` or the private `.marginalia-r/bin/Rscript` created with `npm run setup:analysis-r`. The R builder uses Miniconda or Anaconda and conda-forge to install R 4.4, ggplot2, dplyr, and readr, then creates a relocatable same-platform archive with `conda-pack`. After extracting that archive at its final path, run `conda-unpack` once. A bare system R on `PATH` is not silently selected.

Package reporting currently checks numpy, pandas, openpyxl, xlsxwriter, xlrd, pyxlsb, matplotlib, networkx, statsmodels, scipy, python-docx, and python-pptx. Missing packages are reported unavailable.

## Isolation
Each run creates fresh `marginalia-analysis-*` scratch in OS temp. Inputs are copied under basename; duplicate basenames are rejected; inputs must be regular files. `analysis.py` or `analysis.R` runs with scratch plus its interpreter paths readable, home broadly denied, and writes restricted to scratch. Outputs must be written under scratch `output/`; trusted host code copies them to the requested output directory only after exit code 0. Scratch is removed and the sandbox reset. MCP workspace paths are rejected if they resolve outside the workspace root.

## Network
Network is denied with an empty allowlist, wildcard deny, strict allowlist, and cleared HTTP/HTTPS/ALL proxy variables. Treat this runtime as offline.

## Concurrency/result behavior
Runs are serialized through a queue because sandbox initialization/reset is process-global. Sandbox policy failures are annotated in stderr.

## Current limitations
Do **not** claim features not present in the current implementation:
- no explicit memory cap in `runAnalysis`;
- no per-run `run.json` emitted by the runtime;
- output files copy only on exit code 0;
- a non-empty output directory is required if files are produced;
- R cannot update vault SQLite databases through the `run_python` write-back contract;
- these are Python and R analysis tools, not unrestricted shell.

Suggested descriptor:
```yaml
id: analysis-runtime
provider: marginalia
python: true
r: when-installed
input_files: true
output_files: true
stdout: true
stderr: true
exit_code: true
network: false
sandboxed: true
timeout_enforced: false
memory_limit_enforced: false
package_discovery: true
```
