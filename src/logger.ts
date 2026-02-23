import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Logger {
  private logFile: string | null;
  private verbose: boolean;

  constructor(logFile: string | null, verbose: boolean) {
    this.logFile = logFile;
    this.verbose = verbose;
    if (this.logFile) {
      mkdirSync(dirname(this.logFile), { recursive: true });
    }
  }

  info(message: string, data?: Record<string, unknown>): void {
    this.write('INFO', message, data);
  }

  warn(message: string, data?: Record<string, unknown>): void {
    this.write('WARN', message, data);
  }

  error(message: string, data?: Record<string, unknown>): void {
    this.write('ERROR', message, data);
  }

  debug(message: string, data?: Record<string, unknown>): void {
    if (this.verbose) {
      this.write('DEBUG', message, data);
    }
  }

  private write(level: string, message: string, data?: Record<string, unknown>): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...data,
    };

    if (this.logFile) {
      appendFileSync(this.logFile, JSON.stringify(entry) + '\n');
    }

    if (this.verbose || level === 'ERROR' || level === 'WARN') {
      const prefix = level === 'ERROR' ? '\x1b[31m' : level === 'WARN' ? '\x1b[33m' : '\x1b[90m';
      const reset = '\x1b[0m';
      const isTTY = process.stderr.isTTY;
      const line = isTTY
        ? `${prefix}[cc-resilient] ${level}: ${message}${reset}\n`
        : `[cc-resilient] ${level}: ${message}\n`;
      process.stderr.write(line);
    }
  }
}
