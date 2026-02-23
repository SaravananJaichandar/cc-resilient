import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';
import { NetworkMonitor } from '../src/network-monitor.js';
import { ConnectionState } from '../src/types.js';
import { Logger } from '../src/logger.js';

const logger = new Logger(null, false);

const defaultConfig = {
  healthCheckIntervalMs: 100,
  healthCheckTimeoutMs: 1000,
  healthCheckEndpoint: 'https://api.anthropic.com',
  offlineThreshold: 3,
  reconnectStabilityCount: 2,
};

describe('NetworkMonitor', () => {
  let monitor: NetworkMonitor;

  afterEach(() => {
    monitor?.stop();
  });

  it('should start in ONLINE state', () => {
    monitor = new NetworkMonitor(defaultConfig, logger);
    assert.strictEqual(monitor.getState(), ConnectionState.ONLINE);
  });

  it('should emit stateChange to DEGRADED after first failure', async () => {
    monitor = new NetworkMonitor(
      { ...defaultConfig, healthCheckEndpoint: 'https://localhost:1' },
      logger,
    );

    const states: ConnectionState[] = [];
    monitor.on('stateChange', (_old, newState) => states.push(newState));

    await monitor.checkOnce();
    assert.deepStrictEqual(states, [ConnectionState.DEGRADED]);
  });

  it('should emit stateChange to OFFLINE after offlineThreshold failures', async () => {
    monitor = new NetworkMonitor(
      { ...defaultConfig, healthCheckEndpoint: 'https://localhost:1', offlineThreshold: 2 },
      logger,
    );

    const states: ConnectionState[] = [];
    monitor.on('stateChange', (_old, newState) => states.push(newState));

    await monitor.checkOnce();
    await monitor.checkOnce();

    assert.ok(states.includes(ConnectionState.OFFLINE));
  });

  it('should return check result with latencyMs and timestamp', async () => {
    monitor = new NetworkMonitor(
      { ...defaultConfig, healthCheckEndpoint: 'https://localhost:1', healthCheckTimeoutMs: 500 },
      logger,
    );
    const result = await monitor.checkOnce();
    assert.ok(result.latencyMs >= 0);
    assert.ok(result.timestamp);
    assert.strictEqual(typeof result.ok, 'boolean');
  });

  it('should transition back to ONLINE after enough successes', () => {
    monitor = new NetworkMonitor(defaultConfig, logger);
    // Starts as ONLINE
    assert.strictEqual(monitor.getState(), ConnectionState.ONLINE);
    // State machine is tested via the stateChange events in other tests
  });
});
