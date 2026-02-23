import { WrapperState } from './types.js';
import type { CcResilientConfig } from './types.js';
import { Logger } from './logger.js';
import { NetworkMonitor } from './network-monitor.js';
import { ProcessMonitor } from './process-monitor.js';
import { SessionTracker } from './session-tracker.js';
import { StatusDisplay } from './status-display.js';
import { RecoveryManager } from './recovery-manager.js';

export class CcResilientWrapper {
  private networkMonitor: NetworkMonitor;
  private processMonitor: ProcessMonitor;
  private sessionTracker: SessionTracker;
  private statusDisplay: StatusDisplay;
  private recoveryManager: RecoveryManager;
  private logger: Logger;

  constructor(
    private claudeArgs: string[],
    private config: CcResilientConfig,
  ) {
    this.logger = new Logger(config.logFile, config.verbose);
    this.statusDisplay = new StatusDisplay();
    this.networkMonitor = new NetworkMonitor(config, this.logger);
    this.processMonitor = new ProcessMonitor(config, this.logger);
    this.sessionTracker = new SessionTracker(process.cwd(), this.logger);
    this.recoveryManager = new RecoveryManager(
      this.networkMonitor,
      this.processMonitor,
      this.sessionTracker,
      this.statusDisplay,
      config,
      this.logger,
    );
    this.recoveryManager.setClaudeArgs(claudeArgs);
  }

  async run(): Promise<number> {
    this.statusDisplay.showStarting();
    this.logger.info('cc-resilient starting', {
      args: this.claudeArgs,
      config: {
        healthCheckIntervalMs: this.config.healthCheckIntervalMs,
        processHangTimeoutMs: this.config.processHangTimeoutMs,
        autoResume: this.config.autoResume,
      },
    });

    const initialCheck = await this.networkMonitor.checkOnce();
    if (!initialCheck.ok) {
      this.statusDisplay.showError(
        `Cannot reach ${this.config.healthCheckEndpoint}. Check your network and try again.`,
      );
      return 1;
    }

    this.networkMonitor.start();
    this.recoveryManager.setState(WrapperState.RUNNING);

    this.processMonitor.spawnClaude(this.claudeArgs);
    this.statusDisplay.showRunning();

    this.processMonitor.on('stdout', (chunk: Buffer) => {
      this.sessionTracker.extractSessionIdFromOutput(chunk.toString());
    });

    return new Promise<number>((resolve) => {
      this.processMonitor.on('exit', (code: number | null) => {
        const state = this.recoveryManager.getState();
        if (state === WrapperState.RUNNING || state === WrapperState.STARTING) {
          this.networkMonitor.stop();
          this.statusDisplay.showExit(code);
          resolve(code ?? 0);
        }
      });

      this.recoveryManager.on('done', (code: number) => {
        this.networkMonitor.stop();
        resolve(code);
      });

      process.on('SIGINT', () => {
        this.logger.info('SIGINT received, shutting down');
        this.networkMonitor.stop();
        if (this.processMonitor.isAlive()) {
          this.processMonitor.gracefulKill().then(() => resolve(130));
        } else {
          resolve(130);
        }
      });

      process.on('SIGTERM', () => {
        this.logger.info('SIGTERM received, shutting down');
        this.networkMonitor.stop();
        if (this.processMonitor.isAlive()) {
          this.processMonitor.gracefulKill().then(() => resolve(143));
        } else {
          resolve(143);
        }
      });
    });
  }
}
