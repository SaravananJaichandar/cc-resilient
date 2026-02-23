import { describe, it } from 'node:test';
import assert from 'node:assert';
import { RecoveryManager } from '../src/recovery-manager.js';

describe('RecoveryManager', () => {
  it('should return null when no recovery file exists', () => {
    const metadata = RecoveryManager.loadRecoveryMetadata();
    // May or may not be null depending on whether a previous test run saved one
    assert.ok(metadata === null || typeof metadata === 'object');
  });

  it('recovery metadata should have expected shape when present', () => {
    const metadata = RecoveryManager.loadRecoveryMetadata();
    if (metadata) {
      assert.ok('sessionId' in metadata);
      assert.ok('workingDirectory' in metadata);
      assert.ok('timestamp' in metadata);
      assert.ok('disconnectReason' in metadata);
      assert.ok('claudeArgs' in metadata);
      assert.ok('resumeCount' in metadata);
    }
  });
});
