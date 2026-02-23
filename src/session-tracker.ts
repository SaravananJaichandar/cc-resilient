import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Logger } from './logger.js';

export class SessionTracker {
  private sessionId: string | null = null;
  private projectDir: string;
  private startTime: number;

  constructor(
    private workingDirectory: string,
    private logger: Logger,
  ) {
    this.projectDir = this.getProjectDir();
    this.startTime = Date.now();
  }

  setSessionId(id: string): void {
    this.sessionId = id;
    this.logger.info('Session ID set', { sessionId: id });
  }

  getSessionId(): string | null {
    if (this.sessionId) return this.sessionId;
    this.sessionId = this.discoverSessionId();
    return this.sessionId;
  }

  private discoverSessionId(): string | null {
    try {
      const files = readdirSync(this.projectDir)
        .filter((f) => f.endsWith('.jsonl'))
        .map((f) => ({
          name: f,
          path: join(this.projectDir, f),
          mtime: statSync(join(this.projectDir, f)).mtimeMs,
        }))
        .filter((f) => f.mtime >= this.startTime - 5000)
        .sort((a, b) => b.mtime - a.mtime);

      if (files.length === 0) return null;

      const newestFile = files[0];
      const sessionId = newestFile.name.replace('.jsonl', '');

      const firstLine = readFileSync(newestFile.path, 'utf-8').split('\n')[0];
      if (firstLine) {
        try {
          const parsed = JSON.parse(firstLine);
          if (parsed.sessionId) {
            this.logger.debug('Session ID from JSONL', { sessionId: parsed.sessionId });
            return parsed.sessionId;
          }
        } catch {
          // fall through to filename-based ID
        }
      }

      this.logger.debug('Session ID from filename', { sessionId });
      return sessionId;
    } catch (err) {
      this.logger.debug('Could not discover session ID', { error: String(err) });
      return null;
    }
  }

  extractSessionIdFromOutput(data: string): void {
    if (this.sessionId) return;

    try {
      const lines = data.split('\n').filter((l) => l.trim());
      for (const line of lines) {
        const parsed = JSON.parse(line);
        if (parsed.session_id) {
          this.setSessionId(parsed.session_id);
          return;
        }
        if (parsed.sessionId) {
          this.setSessionId(parsed.sessionId);
          return;
        }
      }
    } catch {
      // not JSON output, ignore
    }
  }

  private getProjectDir(): string {
    const encoded = this.workingDirectory.replace(/\//g, '-');
    return join(homedir(), '.claude', 'projects', encoded);
  }
}
