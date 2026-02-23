import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { ProcessMonitor } from '../src/process-monitor.js';
import { Logger } from '../src/logger.js';

const logger = new Logger(null, false);

describe('ProcessMonitor', () => {
  let monitor: ProcessMonitor;

  afterEach(async () => {
    if (monitor?.isAlive()) {
      await monitor.gracefulKill();
    }
  });

  it('should report isAlive as false before spawning', () => {
    monitor = new ProcessMonitor(
      { processHangTimeoutMs: 60000, gracefulShutdownTimeoutMs: 5000 },
      logger,
    );
    assert.strictEqual(monitor.isAlive(), false);
  });

  it('should have zero last activity before spawning', () => {
    monitor = new ProcessMonitor(
      { processHangTimeoutMs: 60000, gracefulShutdownTimeoutMs: 5000 },
      logger,
    );
    assert.strictEqual(monitor.getLastActivity(), 0);
  });

  it('should detect interactive mode from args', () => {
    monitor = new ProcessMonitor(
      { processHangTimeoutMs: 60000, gracefulShutdownTimeoutMs: 5000 },
      logger,
    );
    assert.strictEqual(monitor.getIsInteractive(), false);
  });

  it('should return undefined pid before spawning', () => {
    monitor = new ProcessMonitor(
      { processHangTimeoutMs: 60000, gracefulShutdownTimeoutMs: 5000 },
      logger,
    );
    assert.strictEqual(monitor.getPid(), undefined);
  });
});
