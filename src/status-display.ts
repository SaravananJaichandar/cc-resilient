import { ConnectionState, WrapperState } from './types.js';

const isTTY = process.stderr.isTTY ?? false;

const colors = {
  red: isTTY ? '\x1b[31m' : '',
  green: isTTY ? '\x1b[32m' : '',
  yellow: isTTY ? '\x1b[33m' : '',
  cyan: isTTY ? '\x1b[36m' : '',
  dim: isTTY ? '\x1b[90m' : '',
  bold: isTTY ? '\x1b[1m' : '',
  reset: isTTY ? '\x1b[0m' : '',
};

export class StatusDisplay {
  showStarting(): void {
    this.write(`${colors.cyan}[cc-resilient]${colors.reset} Starting with network resilience...\n`);
  }

  showRunning(sessionId?: string | null): void {
    const session = sessionId ? ` | Session: ${sessionId.substring(0, 8)}...` : '';
    this.write(`${colors.green}[cc-resilient]${colors.reset} ONLINE${session}\n`);
  }

  showDegraded(): void {
    this.write(`${colors.yellow}[cc-resilient]${colors.reset} Network degraded, monitoring...\n`);
  }

  showDisconnect(reason: string): void {
    this.write(
      `\n${colors.bold}${colors.red}[cc-resilient] DISCONNECTED${colors.reset} - ${reason}\n` +
        `${colors.dim}[cc-resilient] Session state saved. Waiting for reconnection...${colors.reset}\n`,
    );
  }

  showReconnecting(): void {
    this.write(`${colors.yellow}[cc-resilient]${colors.reset} Network detected, verifying stability...\n`);
  }

  showResuming(attempt: number): void {
    this.write(
      `${colors.bold}${colors.green}[cc-resilient] RECONNECTED${colors.reset} - Resuming session (attempt ${attempt})...\n`,
    );
  }

  showResumeSuccess(): void {
    this.write(`${colors.green}[cc-resilient]${colors.reset} Session resumed successfully.\n`);
  }

  showResumeFailed(reason: string): void {
    this.write(`${colors.red}[cc-resilient]${colors.reset} Resume failed: ${reason}\n`);
  }

  showMaxResumesReached(): void {
    this.write(
      `${colors.bold}${colors.red}[cc-resilient]${colors.reset} Max resume attempts reached. ` +
        `Run ${colors.bold}claude --continue${colors.reset} to resume manually.\n`,
    );
  }

  showError(message: string): void {
    this.write(`${colors.red}[cc-resilient] ERROR:${colors.reset} ${message}\n`);
  }

  showNetworkState(state: ConnectionState): void {
    switch (state) {
      case ConnectionState.ONLINE:
        this.showRunning();
        break;
      case ConnectionState.DEGRADED:
        this.showDegraded();
        break;
      case ConnectionState.OFFLINE:
        this.showDisconnect('Network loss detected');
        break;
      case ConnectionState.RECONNECTING:
        this.showReconnecting();
        break;
    }
  }

  showExit(code: number | null): void {
    if (code === 0) {
      this.write(`${colors.dim}[cc-resilient] Claude exited normally.${colors.reset}\n`);
    } else {
      this.write(`${colors.yellow}[cc-resilient]${colors.reset} Claude exited with code ${code}\n`);
    }
  }

  private write(text: string): void {
    process.stderr.write(text);
  }
}
