import { EventEmitter } from 'node:events';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { ConnectionState, WrapperState } from './types.js';
import type { CcResilientConfig, RecoveryMetadata } from './types.js';
import type { NetworkMonitor } from './network-monitor.js';
import type { ProcessMonitor } from './process-monitor.js';
import type { SessionTracker } from './session-tracker.js';
import type { StatusDisplay } from './status-display.js';
import type { Logger } from './logger.js';

const RECOVERY_DIR = join(homedir(), '.cc-resilient');
const RECOVERY_FILE = join(RECOVERY_DIR, 'recovery.json');

export class RecoveryManager extends EventEmitter {
  private state: WrapperState = WrapperState.STARTING;
  private resumeAttempts = 0;
  private claudeArgs: string[] = [];
  private wasOffline = false;

  constructor(
    private networkMonitor: NetworkMonitor,
    private processMonitor: ProcessMonitor,
    private sessionTracker: SessionTracker,
    private statusDisplay: StatusDisplay,
    private config: CcResilientConfig,
    private logger: Logger,
  ) {
    super();
    this.wireEvents();
  }

  setClaudeArgs(args: string[]): void {
    this.claudeArgs = args;
  }

  getState(): WrapperState {
    return this.state;
  }

  setState(state: WrapperState): void {
    const old = this.state;
    this.state = state;
    if (old !== state) {
      this.logger.debug(`Wrapper state: ${old} -> ${state}`);
      this.emit('stateChange', old, state);
    }
  }

  private wireEvents(): void {
    this.networkMonitor.on('stateChange', (_old: ConnectionState, newState: ConnectionState) => {
      if (newState === ConnectionState.OFFLINE) {
        this.handleDisconnect('network').catch((err) => {
          this.logger.error('Disconnect handler error', { error: String(err) });
        });
      }

      if (newState === ConnectionState.ONLINE && this.wasOffline) {
        this.handleReconnect().catch((err) => {
          this.logger.error('Reconnect handler error', { error: String(err) });
        });
      }

      if (newState === ConnectionState.OFFLINE) {
        this.wasOffline = true;
      }
    });

    this.processMonitor.on('hang', () => {
      this.handleDisconnect('hang').catch((err) => {
        this.logger.error('Hang handler error', { error: String(err) });
      });
    });
  }

  private async handleDisconnect(reason: 'network' | 'hang'): Promise<void> {
    if (this.state === WrapperState.DISCONNECTED || this.state === WrapperState.WAITING_RECONNECT) {
      return;
    }

    this.logger.info('Handling disconnect', { reason });
    this.statusDisplay.showDisconnect(reason === 'network' ? 'Network loss detected' : 'Process hang detected');

    this.saveRecoveryMetadata(reason);

    if (this.processMonitor.isAlive()) {
      await this.processMonitor.gracefulKill();
    }

    this.setState(WrapperState.DISCONNECTED);

    if (reason === 'hang') {
      const networkState = this.networkMonitor.getState();
      if (networkState === ConnectionState.ONLINE) {
        this.logger.info('Network is up despite hang, attempting resume');
        await this.handleReconnect();
        return;
      }
    }

    this.setState(WrapperState.WAITING_RECONNECT);
  }

  private async handleReconnect(): Promise<void> {
    if (this.state === WrapperState.RESUMING) return;

    this.logger.info('Network reconnected, preparing to resume');
    this.statusDisplay.showReconnecting();

    await this.delay(this.config.autoResumeDelayMs);

    if (this.networkMonitor.getState() !== ConnectionState.ONLINE) {
      this.logger.warn('Network dropped again during stability wait');
      this.setState(WrapperState.WAITING_RECONNECT);
      return;
    }

    if (!this.config.autoResume) {
      const confirmed = await this.promptUser('Network restored. Resume session? [Y/n] ');
      if (!confirmed) {
        this.logger.info('User declined resume');
        this.setState(WrapperState.COMPLETED);
        this.emit('done', 0);
        return;
      }
    }

    await this.attemptResume();
  }

  private async attemptResume(): Promise<void> {
    this.resumeAttempts++;

    if (this.resumeAttempts > this.config.maxResumeAttempts) {
      this.logger.error('Max resume attempts reached');
      this.statusDisplay.showMaxResumesReached();
      this.setState(WrapperState.FAILED);
      this.emit('done', 1);
      return;
    }

    this.logger.info('Attempting resume', { attempt: this.resumeAttempts });
    this.statusDisplay.showResuming(this.resumeAttempts);
    this.setState(WrapperState.RESUMING);

    const isInteractive = this.processMonitor.getIsInteractive();
    const resumeArgs = this.buildResumeArgs(isInteractive);

    this.logger.debug('Resume command', { args: resumeArgs });

    try {
      this.processMonitor.spawnClaude(resumeArgs);
      this.wasOffline = false;
      this.setState(WrapperState.RUNNING);
      this.statusDisplay.showResumeSuccess();

      this.processMonitor.once('exit', (code: number | null) => {
        if (this.state === WrapperState.RUNNING) {
          this.setState(WrapperState.COMPLETED);
          this.emit('done', code ?? 0);
        }
      });

      this.processMonitor.once('error', (err: Error) => {
        this.logger.error('Resume process error', { error: err.message });
        this.statusDisplay.showResumeFailed(err.message);
        if (this.resumeAttempts < this.config.maxResumeAttempts) {
          this.delay(2000).then(() => this.attemptResume());
        } else {
          this.statusDisplay.showMaxResumesReached();
          this.setState(WrapperState.FAILED);
          this.emit('done', 1);
        }
      });
    } catch (err) {
      this.logger.error('Failed to spawn resume process', { error: String(err) });
      this.statusDisplay.showResumeFailed(String(err));
      this.setState(WrapperState.FAILED);
      this.emit('done', 1);
    }
  }

  private buildResumeArgs(interactive: boolean): string[] {
    const timestamp = new Date().toISOString();
    const prompt = this.config.resumePrompt.replace('{timestamp}', timestamp);

    if (interactive) {
      return ['--continue'];
    }

    return ['--continue', '-p', prompt];
  }

  private saveRecoveryMetadata(reason: 'network' | 'hang' | 'crash'): void {
    const metadata: RecoveryMetadata = {
      sessionId: this.sessionTracker.getSessionId(),
      workingDirectory: process.cwd(),
      timestamp: new Date().toISOString(),
      lastActivityTimestamp: new Date(this.processMonitor.getLastActivity()).toISOString(),
      disconnectReason: reason,
      claudeArgs: this.claudeArgs,
      pid: this.processMonitor.getPid() ?? 0,
      resumeCount: this.resumeAttempts,
    };

    try {
      mkdirSync(RECOVERY_DIR, { recursive: true });
      writeFileSync(RECOVERY_FILE, JSON.stringify(metadata, null, 2));
      this.logger.info('Recovery metadata saved', { path: RECOVERY_FILE });
    } catch (err) {
      this.logger.error('Failed to save recovery metadata', { error: String(err) });
    }
  }

  private async promptUser(question: string): Promise<boolean> {
    return new Promise((resolve) => {
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      rl.question(question, (answer) => {
        rl.close();
        const normalized = answer.trim().toLowerCase();
        resolve(normalized === '' || normalized === 'y' || normalized === 'yes');
      });
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  static loadRecoveryMetadata(): RecoveryMetadata | null {
    try {
      const raw = readFileSync(RECOVERY_FILE, 'utf-8');
      return JSON.parse(raw) as RecoveryMetadata;
    } catch {
      return null;
    }
  }
}
