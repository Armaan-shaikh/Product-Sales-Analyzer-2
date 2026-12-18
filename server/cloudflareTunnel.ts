import { type ChildProcess, execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type CloudflareTunnelState = 'stopped' | 'downloading' | 'starting' | 'running' | 'error';

export interface CloudflareTunnelStatus {
  status: CloudflareTunnelState;
  url: string | null;
  error: string | null;
  startedAt: string | null;
  binaryReady: boolean;
}

const TRY_CLOUDFLARE_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i;

function getDownloadSpec(): { url: string; fileName: string } {
  if (process.platform === 'win32') {
    const file =
      process.arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe';
    return {
      url: `https://github.com/cloudflare/cloudflared/releases/latest/download/${file}`,
      fileName: 'cloudflared.exe',
    };
  }
  if (process.platform === 'darwin') {
    const file =
      process.arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz';
    return {
      url: `https://github.com/cloudflare/cloudflared/releases/latest/download/${file}`,
      fileName: 'cloudflared',
    };
  }
  const file =
    process.arch === 'arm64' ? 'cloudflared-linux-arm64' : 'cloudflared-linux-amd64';
  return {
    url: `https://github.com/cloudflare/cloudflared/releases/latest/download/${file}`,
    fileName: 'cloudflared',
  };
}

async function findCloudflaredBinary(runtimeDir: string): Promise<string | null> {
  const localBin = path.join(runtimeDir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  if (fs.existsSync(localBin)) {
    return localBin;
  }

  if (process.platform === 'win32') {
    const programFilesCandidates = [
      'C:\\Program Files\\cloudflared\\cloudflared.exe',
      'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    ];
    for (const candidate of programFilesCandidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  try {
    await execFileAsync('cloudflared', ['--version'], { timeout: 1500, windowsHide: true });
    return 'cloudflared';
  } catch {
    return null;
  }
}

async function downloadCloudflaredBinary(runtimeDir: string): Promise<string> {
  if (process.platform === 'darwin') {
    throw new Error('On macOS, please install cloudflared via "brew install cloudflared".');
  }
  const spec = getDownloadSpec();
  fs.mkdirSync(runtimeDir, { recursive: true });
  const targetPath = path.join(runtimeDir, spec.fileName);
  const tempPath = `${targetPath}.downloading`;

  const response = await fetch(spec.url, { redirect: 'follow' });
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download cloudflared (HTTP ${response.status}).`);
  }

  try {
    await pipeline(
      Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream),
      fs.createWriteStream(tempPath),
    );
    if (process.platform !== 'win32') {
      fs.chmodSync(tempPath, 0o755);
    }
    fs.renameSync(tempPath, targetPath);
    return targetPath;
  } catch (err) {
    fs.promises.unlink(tempPath).catch(() => {});
    throw err;
  }
}

class CloudflareTunnelManager {
  private readonly runtimeDir: string;
  private proc: ChildProcess | null = null;
  private status: CloudflareTunnelState = 'stopped';
  private url: string | null = null;
  private error: string | null = null;
  private startedAt: string | null = null;
  private binaryPath: string | null = null;
  private startPromise: Promise<void> | null = null;

  constructor(runtimeDir: string) {
    this.runtimeDir = runtimeDir;
    const localBin = path.join(
      this.runtimeDir,
      process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared',
    );
    if (fs.existsSync(localBin)) {
      this.binaryPath = localBin;
    }

    const cleanup = () => {
      if (this.proc && !this.proc.killed) {
        try {
          this.proc.kill();
        } catch {
          // ignore
        }
      }
    };
    process.once('exit', cleanup);
  }

  getStatus(): CloudflareTunnelStatus {
    const localBin = path.join(
      this.runtimeDir,
      process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared',
    );
    return {
      status: this.status,
      url: this.url,
      error: this.error,
      startedAt: this.startedAt,
      binaryReady: Boolean(this.binaryPath) || fs.existsSync(localBin),
    };
  }

  start(port: number): CloudflareTunnelStatus {
    if (
      this.status === 'running' ||
      this.status === 'starting' ||
      this.status === 'downloading'
    ) {
      return this.getStatus();
    }

    this.status = 'starting';
    this.url = null;
    this.error = null;
    this.startedAt = null;
    this.startPromise = this.launchTunnel(port);
    void this.startPromise;
    return this.getStatus();
  }

  stop(): CloudflareTunnelStatus {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
    }
    this.proc = null;
    this.status = 'stopped';
    this.url = null;
    this.error = null;
    this.startedAt = null;
    return this.getStatus();
  }

  private async launchTunnel(port: number): Promise<void> {
    try {
      let bin = await findCloudflaredBinary(this.runtimeDir);
      if (!bin) {
        this.status = 'downloading';
        bin = await downloadCloudflaredBinary(this.runtimeDir);
      }
      this.binaryPath = bin;

      if (this.status === 'stopped') {
        return;
      }

      this.status = 'starting';
      const child = spawn(
        bin,
        ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      this.proc = child;

      let lastLogLine = '';
      const handleOutput = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          lastLogLine = line;
          const match = line.match(TRY_CLOUDFLARE_RE);
          if (match && this.proc === child) {
            this.url = match[0];
            this.status = 'running';
            this.error = null;
            this.startedAt = new Date().toISOString();
          }
        }
      };

      child.stdout?.on('data', handleOutput);
      child.stderr?.on('data', handleOutput);

      child.on('error', (err) => {
        if (this.proc !== child) return;
        this.proc = null;
        this.status = 'error';
        this.url = null;
        this.error = err.message || 'Failed to launch cloudflared.';
      });

      child.on('exit', (code) => {
        if (this.proc !== child) return;
        this.proc = null;
        if (this.status !== 'stopped') {
          this.status = 'error';
          this.url = null;
          this.error =
            lastLogLine || `Cloudflare tunnel exited unexpectedly (code ${code ?? 'unknown'}).`;
        }
      });
    } catch (err) {
      this.proc = null;
      this.status = 'error';
      this.url = null;
      this.error = err instanceof Error ? err.message : 'Failed to start Cloudflare tunnel.';
    }
  }
}

export const cloudflareTunnel = new CloudflareTunnelManager(path.resolve(process.cwd(), 'runtime'));
