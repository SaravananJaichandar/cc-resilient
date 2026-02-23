export enum ConnectionState {
  ONLINE = 'online',
  DEGRADED = 'degraded',
  OFFLINE = 'offline',
  RECONNECTING = 'reconnecting',
}

export enum WrapperState {
  STARTING = 'starting',
  RUNNING = 'running',
  DISCONNECTED = 'disconnected',
  WAITING_RECONNECT = 'waiting_reconnect',
  RESUMING = 'resuming',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

export interface RecoveryMetadata {
  sessionId: string | null;
  workingDirectory: string;
  timestamp: string;
  lastActivityTimestamp: string;
  disconnectReason: 'network' | 'hang' | 'crash';
  claudeArgs: string[];
  pid: number;
  resumeCount: number;
}

export interface CcResilientConfig {
  healthCheckIntervalMs: number;
  healthCheckTimeoutMs: number;
  healthCheckEndpoint: string;
  offlineThreshold: number;
  reconnectStabilityCount: number;
  processHangTimeoutMs: number;
  gracefulShutdownTimeoutMs: number;
  autoResume: boolean;
  autoResumeDelayMs: number;
  maxResumeAttempts: number;
  resumePrompt: string;
  logFile: string | null;
  verbose: boolean;
}

export interface NetworkCheckResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
  timestamp: string;
}

export interface SessionInfo {
  sessionId: string;
  cwd: string;
  messageCount: number;
  lastMessageTimestamp: string;
}
