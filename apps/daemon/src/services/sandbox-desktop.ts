import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SandboxDesktopStatus } from '@phasor/protocol';

interface CmdOutput {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export type CommandRunner = (cmd: string, args: string[], timeoutMs?: number) => Promise<CmdOutput>;

function defaultRunCommand(cmd: string, args: string[], timeoutMs = 10_000): Promise<CmdOutput> {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? err.message)
          });
          return;
        }
        resolve({ ok: true, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
      });
    } catch (err) {
      resolve({ ok: false, stdout: '', stderr: err instanceof Error ? err.message : String(err) });
    }
  });
}

export function resolveSandboxDockerfileDir(): string | null {
  const currentDir =
    typeof __dirname === 'string'
      ? __dirname
      : import.meta.url
        ? path.dirname(fileURLToPath(import.meta.url))
        : process.cwd();
  const candidates = [
    path.resolve(currentDir, '../../../../native/sandbox-desktop'),
    path.resolve(currentDir, '../../../native/sandbox-desktop'),
    path.resolve(process.cwd(), 'native/sandbox-desktop')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Dockerfile'))) {
      return dir;
    }
  }
  return null;
}

export class SandboxDesktopManager {
  private readonly containerName: string;
  private readonly imageName: string;
  private readonly vncPort: number;
  private readonly noVncPort: number;
  private readonly runCmd: CommandRunner;
  private startedAt: string | null = null;

  constructor(opts?: {
    containerName?: string;
    imageName?: string;
    vncPort?: number;
    noVncPort?: number;
    runCmd?: CommandRunner;
  }) {
    this.containerName = opts?.containerName ?? 'phasor-sandbox-desktop';
    this.imageName = opts?.imageName ?? 'phasor-sandbox-desktop:latest';
    this.vncPort = opts?.vncPort ?? 5900;
    this.noVncPort = opts?.noVncPort ?? 6080;
    this.runCmd = opts?.runCmd ?? defaultRunCommand;
  }

  async getStatus(): Promise<SandboxDesktopStatus> {
    const dockerVer = await this.runCmd(
      'docker',
      ['version', '--format', '{{.Server.Version}}'],
      3000
    );
    if (!dockerVer.ok) {
      return {
        backend: 'none',
        dockerAvailable: false,
        running: false,
        containerName: this.containerName,
        imageName: this.imageName,
        display: ':99',
        vncPort: this.vncPort,
        noVncPort: this.noVncPort,
        previewUrl: null,
        startedAt: null,
        detail:
          'Docker daemon not detected. Install/start Docker Desktop to launch an isolated noVNC virtual desktop sandbox.'
      };
    }

    const inspect = await this.runCmd(
      'docker',
      ['inspect', '-f', '{{.State.Running}}', this.containerName],
      3000
    );
    const running = inspect.ok && inspect.stdout.trim() === 'true';
    const previewUrl = running
      ? `http://127.0.0.1:${this.noVncPort}/vnc.html?autoconnect=true&resize=scale`
      : null;

    return {
      backend: 'docker-xvfb',
      dockerAvailable: true,
      running,
      containerName: this.containerName,
      imageName: this.imageName,
      display: ':99',
      vncPort: this.vncPort,
      noVncPort: this.noVncPort,
      previewUrl,
      startedAt: running ? this.startedAt : null,
      detail: running
        ? `Isolated virtual desktop running on display :99 (noVNC live preview at ${previewUrl}).`
        : `Docker ${dockerVer.stdout.trim()} ready. Click Start Sandbox to launch an isolated virtual desktop without disturbing your host mouse/keyboard.`
    };
  }

  async start(): Promise<SandboxDesktopStatus> {
    const current = await this.getStatus();
    if (!current.dockerAvailable) {
      throw new Error('SANDBOX_DOCKER_UNAVAILABLE: Docker daemon is not running.');
    }
    if (current.running) {
      return current;
    }

    // Ensure sandbox image exists; build from native/sandbox-desktop if needed.
    const imgCheck = await this.runCmd('docker', ['image', 'inspect', this.imageName], 4000);
    if (!imgCheck.ok) {
      const dockerfileDir = resolveSandboxDockerfileDir();
      if (!dockerfileDir) {
        throw new Error('SANDBOX_DOCKERFILE_MISSING: native/sandbox-desktop/Dockerfile not found.');
      }
      const buildRes = await this.runCmd(
        'docker',
        ['build', '-t', this.imageName, dockerfileDir],
        180_000
      );
      if (!buildRes.ok) {
        throw new Error(`SANDBOX_BUILD_FAILED: ${buildRes.stderr.slice(0, 300)}`);
      }
    }

    await this.runCmd('docker', ['rm', '-f', this.containerName], 5000);
    const runRes = await this.runCmd(
      'docker',
      [
        'run',
        '-d',
        '--name',
        this.containerName,
        '-p',
        `127.0.0.1:${this.vncPort}:5900`,
        '-p',
        `127.0.0.1:${this.noVncPort}:6080`,
        this.imageName
      ],
      15_000
    );
    if (!runRes.ok) {
      throw new Error(`SANDBOX_START_FAILED: ${runRes.stderr.slice(0, 300)}`);
    }

    this.startedAt = new Date().toISOString();
    return this.getStatus();
  }

  async stop(): Promise<SandboxDesktopStatus> {
    await this.runCmd('docker', ['rm', '-f', this.containerName], 8000);
    this.startedAt = null;
    return this.getStatus();
  }
}
