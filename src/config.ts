import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { CcResilientConfig } from './types.js';

const DEFAULT_CONFIG: CcResilientConfig = {
  healthCheckIntervalMs: 5000,
  healthCheckTimeoutMs: 3000,
  healthCheckEndpoint: 'https://api.anthropic.com',
  offlineThreshold: 3,
  reconnectStabilityCount: 2,
  processHangTimeoutMs: 300000,
  gracefulShutdownTimeoutMs: 5000,
  autoResume: true,
  autoResumeDelayMs: 2000,
  maxResumeAttempts: 3,
  resumePrompt:
    'You were interrupted by a network disconnection at {timestamp}. Your session has been automatically resumed. Please continue from where you left off. If you were in the middle of a multi-step task, summarize what you have completed so far and continue.',
  logFile: null,
  verbose: false,
};

function loadConfigFile(configPath?: string): Partial<CcResilientConfig> {
  const filePath = configPath ?? join(homedir(), '.cc-resilient.json');
  try {
    const raw = readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as Partial<CcResilientConfig>;
  } catch {
    return {};
  }
}

function validateConfig(config: CcResilientConfig): void {
  if (config.healthCheckIntervalMs <= 0) throw new Error('healthCheckIntervalMs must be positive');
  if (config.healthCheckTimeoutMs <= 0) throw new Error('healthCheckTimeoutMs must be positive');
  if (config.offlineThreshold < 1) throw new Error('offlineThreshold must be at least 1');
  if (config.reconnectStabilityCount < 1) throw new Error('reconnectStabilityCount must be at least 1');
  if (config.processHangTimeoutMs <= 0) throw new Error('processHangTimeoutMs must be positive');
  if (config.gracefulShutdownTimeoutMs <= 0) throw new Error('gracefulShutdownTimeoutMs must be positive');
  if (config.maxResumeAttempts < 1) throw new Error('maxResumeAttempts must be at least 1');
  try {
    new URL(config.healthCheckEndpoint);
  } catch {
    throw new Error('healthCheckEndpoint must be a valid URL');
  }
}

export function loadConfig(
  cliOverrides: Partial<CcResilientConfig> = {},
  configPath?: string,
): CcResilientConfig {
  const fileConfig = loadConfigFile(configPath);
  const merged: CcResilientConfig = {
    ...DEFAULT_CONFIG,
    ...fileConfig,
    ...cliOverrides,
  };
  validateConfig(merged);
  return merged;
}

export { DEFAULT_CONFIG };
