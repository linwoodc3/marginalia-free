// Claude Code and Codex are started directly, never through a shell, so on
// Windows only a real [.]exe starts (detectSubscriptionRuntime looks for one).
// A test that stands in for them with a script whose first line names its
// interpreter can run only where such a script is a program: macOS and Linux.
export const scriptProgramsSkip = process.platform === 'win32'
  && 'stands in for Claude Code or Codex with a script; Windows starts only a real .exe';
