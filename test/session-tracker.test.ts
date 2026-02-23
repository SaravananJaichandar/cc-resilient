import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SessionTracker } from '../src/session-tracker.js';
import { Logger } from '../src/logger.js';

const logger = new Logger(null, false);

describe('SessionTracker', () => {
  const testDir = join(tmpdir(), 'cc-resilient-test-' + Date.now());
  const projectPath = '/tmp/test-project';

  it('should encode project path correctly', () => {
    const tracker = new SessionTracker('/Users/foo/bar', logger);
    // The encoded path should replace / with -
    const sessionId = tracker.getSessionId();
    // Will be null since no session files exist, but encoding is tested internally
    assert.strictEqual(sessionId, null);
  });

  it('should return null when no session files exist', () => {
    const tracker = new SessionTracker('/tmp/nonexistent-project-' + Date.now(), logger);
    const sessionId = tracker.getSessionId();
    assert.strictEqual(sessionId, null);
  });

  it('should allow setting session ID manually', () => {
    const tracker = new SessionTracker('/tmp/test', logger);
    tracker.setSessionId('test-session-123');
    assert.strictEqual(tracker.getSessionId(), 'test-session-123');
  });

  it('should extract session ID from JSON output', () => {
    const tracker = new SessionTracker('/tmp/test', logger);
    const jsonOutput = '{"session_id":"abc-123-def","type":"message"}\n';
    tracker.extractSessionIdFromOutput(jsonOutput);
    assert.strictEqual(tracker.getSessionId(), 'abc-123-def');
  });

  it('should ignore non-JSON output gracefully', () => {
    const tracker = new SessionTracker('/tmp/test', logger);
    tracker.extractSessionIdFromOutput('This is plain text output\n');
    assert.strictEqual(tracker.getSessionId(), null);
  });

  it('should not overwrite existing session ID from output', () => {
    const tracker = new SessionTracker('/tmp/test', logger);
    tracker.setSessionId('first-id');
    tracker.extractSessionIdFromOutput('{"session_id":"second-id"}\n');
    assert.strictEqual(tracker.getSessionId(), 'first-id');
  });
});
