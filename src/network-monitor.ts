import { EventEmitter } from 'node:events';
import https from 'node:https';
import { ConnectionState } from './types.js';
import type { CcResilientConfig, NetworkCheckResult } from './types.js';
import type { Logger } from './logger.js';

export class NetworkMonitor extends EventEmitter {
  private intervalHandle: NodeJS.Timeout | null = null;
  private consecutiveFailures = 0;
  private consecutiveSuccesses = 0;
  private state: ConnectionState = ConnectionState.ONLINE;

  constructor(
    private config: Pick<
      CcResilientConfig,
      'healthCheckIntervalMs' | 'healthCheckTimeoutMs' | 'healthCheckEndpoint' | 'offlineThreshold' | 'reconnectStabilityCount'
    >,
    private logger: Logger,
  ) {
    super();
  }

  start(): void {
    if (this.intervalHandle) return;
    this.logger.debug('Network monitor started', {
      interval: this.config.healthCheckIntervalMs,
      endpoint: this.config.healthCheckEndpoint,
    });
    this.intervalHandle = setInterval(() => {
      this.checkOnce().catch((err) => {
        this.logger.error('Health check error', { error: String(err) });
      });
    }, this.config.healthCheckIntervalMs);
  }

  stop(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
      this.logger.debug('Network monitor stopped');
    }
  }

  getState(): ConnectionState {
    return this.state;
  }

  async checkOnce(): Promise<NetworkCheckResult> {
    const start = Date.now();
    const url = new URL(this.config.healthCheckEndpoint);

    const result = await new Promise<NetworkCheckResult>((resolve) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.healthCheckTimeoutMs);

      const req = https.request(
        {
          hostname: url.hostname,
          port: 443,
          path: '/',
          method: 'HEAD',
          signal: controller.signal,
        },
        () => {
          clearTimeout(timeout);
          resolve({
            ok: true,
            latencyMs: Date.now() - start,
            timestamp: new Date().toISOString(),
          });
        },
      );

      req.on('error', (err: Error) => {
        clearTimeout(timeout);
        resolve({
          ok: false,
          latencyMs: Date.now() - start,
          error: err.message,
          timestamp: new Date().toISOString(),
        });
      });

      req.end();
    });

    this.emit('check', result);
    this.updateState(result);
    return result;
  }

  private updateState(result: NetworkCheckResult): void {
    const oldState = this.state;

    if (result.ok) {
      this.consecutiveFailures = 0;
      this.consecutiveSuccesses++;

      if (this.state === ConnectionState.OFFLINE || this.state === ConnectionState.RECONNECTING) {
        if (this.consecutiveSuccesses >= this.config.reconnectStabilityCount) {
          this.state = ConnectionState.ONLINE;
        } else {
          this.state = ConnectionState.RECONNECTING;
        }
      } else {
        this.state = ConnectionState.ONLINE;
      }
    } else {
      this.consecutiveSuccesses = 0;
      this.consecutiveFailures++;

      if (this.consecutiveFailures >= this.config.offlineThreshold) {
        this.state = ConnectionState.OFFLINE;
      } else if (this.consecutiveFailures > 0) {
        this.state = ConnectionState.DEGRADED;
      }
    }

    if (oldState !== this.state) {
      this.logger.info(`Network state: ${oldState} -> ${this.state}`, {
        consecutiveFailures: this.consecutiveFailures,
        consecutiveSuccesses: this.consecutiveSuccesses,
      });
      this.emit('stateChange', oldState, this.state);
    }
  }
}
