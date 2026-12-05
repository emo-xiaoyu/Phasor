import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

// The daemon runs detached without a console on Windows. Any console-subsystem child
// (git, powershell, agy, npm, reg ...) started without windowsHide would pop up a visible
// console window. Default every child process API to windowsHide: true so agent runs,
// probes and installers stay invisible.
if (process.platform === 'win32') {
  type AnyFn = (...args: unknown[]) => unknown;
  const cp = childProcess as unknown as Record<string, AnyFn>;

  const withHide = (opts: unknown): Record<string, unknown> => {
    if (opts && typeof opts === 'object' && !Array.isArray(opts)) {
      const o = opts as Record<string, unknown>;
      return o.windowsHide === undefined ? { ...o, windowsHide: true } : o;
    }
    return { windowsHide: true };
  };

  const patch = (name: string, optsIndexFor: (args: unknown[]) => number) => {
    const original = cp[name];
    if (typeof original !== 'function') return;
    cp[name] = function patched(this: unknown, ...args: unknown[]) {
      const idx = optsIndexFor(args);
      if (idx >= 0) {
        if (idx < args.length && typeof args[idx] !== 'function') {
          args[idx] = withHide(args[idx]);
        } else {
          args.splice(idx, 0, { windowsHide: true });
        }
      }
      return original.apply(this, args);
    };
  };

  // spawn(cmd, args?, opts?) / spawnSync / execFile / execFileSync share (cmd, args?, opts?)
  const fileStyle = (args: unknown[]) => (Array.isArray(args[1]) ? 2 : 1);
  // exec(cmd, opts?, cb?) / execSync(cmd, opts?)
  const shellStyle = () => 1;

  patch('spawn', fileStyle);
  patch('spawnSync', fileStyle);
  patch('execFile', fileStyle);
  patch('execFileSync', fileStyle);
  patch('exec', shellStyle);
  patch('execSync', shellStyle);

  try {
    syncBuiltinESMExports();
  } catch {
    // Older runtimes without ESM sync still benefit via CommonJS property lookups
  }
}
