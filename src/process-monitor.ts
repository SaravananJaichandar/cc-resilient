import { EventEmitter } from 'node:events';
import { spawn, type ChildProcess } from 'node:child_process';
import type { CcResilientConfig } from './types.js';
import type { Logger } from './logger.js';

export class ProcessMonitor extends EventEmitter {
  private childProcess: ChildProcess | null = null;
  private lastActivityTimestamp = 0;
  private hangCheckInterval: NodeJS.Timeout | null = null;
  private isInteractive = false;

  constructor(
    private config: Pick<CcResilientConfig, 'processHangTimeoutMs' | 'gracefulShutdownTimeoutMs'>,
    private logger: Logger,
  ) {
    super();
  }

  spawnClaude(args: string[]): ChildProcess {
    this.isInteractive = !args.includes('-p') && !args.includes('--print');
    this.lastActivityTimestamp = Date.now();

    this.logger.debug('Spawning claude', { args, interactive: this.isInteractive });

    this.childProcess = spawn('claude', args, {
      stdio: [
        this.isInteractive ? 'inherit' : 'pipe',
        'pipe',
        'pipe',
      ],
      env: { ...process.env },
      cwd: process.cwd(),
    });

    this.childProcess.stdout?.on('data', (chunk: Buffer) => {
      this.lastActivityTimestamp = Date.now();
      process.stdout.write(chunk);
      this.emit('stdout', chunk);
    });

    this.childProcess.stderr?.on('data', (chunk: Buffer) => {
      this.lastActivityTimestamp = Date.now();
      process.stderr.write(chunk);
      this.emit('stderr', chunk);
    });

    this.childProcess.on('exit', (code, signal) => {
      this.logger.info('Claude process exited', { code, signal });
      this.stopHangDetection();
      this.emit('exit', code, signal);
    });

    this.childProcess.on('error', (err) => {
      this.logger.error('Claude process error', { error: err.message });
      this.stopHangDetection();
      this.emit('error', err);
    });

    this.startHangDetection();
    return this.childProcess;
  }

  async gracefulKill(): Promise<void> {
    if (!this.childProcess || this.childProcess.exitCode !== null) return;

    const pid = this.childProcess.pid;
    this.logger.info('Sending SIGTERM to claude', { pid });
    this.childProcess.kill('SIGTERM');

    await new Promise<void>((resolve) => {
      const forceKillTimer = setTimeout(() => {
        if (this.childProcess && this.childProcess.exitCode === null) {
          this.logger.warn('SIGTERM timeout, sending SIGKILL', { pid });
          this.childProcess.kill('SIGKILL');
        }
        resolve();
      }, this.config.gracefulShutdownTimeoutMs);

      this.childProcess!.once('exit', () => {
        clearTimeout(forceKillTimer);
        resolve();
      });
    });

    this.stopHangDetection();
  }

  isAlive(): boolean {
    return this.childProcess !== null && this.childProcess.exitCode === null;
  }

  getLastActivity(): number {
    return this.lastActivityTimestamp;
  }

  getPid(): number | undefined {
    return this.childProcess?.pid;
  }

  getIsInteractive(): boolean {
    return this.isInteractive;
  }

  private startHangDetection(): void {
    this.hangCheckInterval = setInterval(() => {
      if (!this.isAlive()) return;

      const elapsed = Date.now() - this.lastActivityTimestamp;
      if (elapsed >= this.config.processHangTimeoutMs) {
        this.logger.warn('Hang detected', {
          elapsedMs: elapsed,
          threshold: this.config.processHangTimeoutMs,
        });
        this.emit('hang');
      }
    }, 10_000);
  }

  private stopHangDetection(): void {
    if (this.hangCheckInterval) {
      clearInterval(this.hangCheckInterval);
      this.hangCheckInterval = null;
    }
  }
}
