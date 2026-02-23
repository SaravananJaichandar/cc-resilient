import { Command } from 'commander';
import { loadConfig } from './config.js';
import { CcResilientWrapper } from './wrapper.js';
import { RecoveryManager } from './recovery-manager.js';
import type { CcResilientConfig } from './types.js';

export function createCli(): Command {
  const program = new Command();

  program
    .name('cc-resilient')
    .description('Network-resilient wrapper for Claude Code CLI')
    .version('0.1.0')
    .option('--health-interval <ms>', 'Health check interval in ms', '5000')
    .option('--health-timeout <ms>', 'Health check timeout in ms', '3000')
    .option('--hang-timeout <ms>', 'Process hang timeout in ms', '300000')
    .option('--no-auto-resume', 'Disable automatic resume on reconnect')
    .option('--max-resumes <n>', 'Maximum resume attempts', '3')
    .option('--resume-prompt <text>', 'Custom prompt for resume context')
    .option('--log-file <path>', 'Write logs to file')
    .option('--verbose', 'Enable verbose output', false)
    .option('--config <path>', 'Path to config file')
    .option('--status', 'Show last recovery state and exit')
    .allowUnknownOption(true)
    .argument('[claude-args...]', 'Arguments to pass through to claude')
    .action(async (claudeArgs: string[], options) => {
      if (options.status) {
        showStatus();
        return;
      }

      const cliOverrides: Partial<CcResilientConfig> = {};

      if (options.healthInterval !== '5000') {
        cliOverrides.healthCheckIntervalMs = parseInt(options.healthInterval, 10);
      }
      if (options.healthTimeout !== '3000') {
        cliOverrides.healthCheckTimeoutMs = parseInt(options.healthTimeout, 10);
      }
      if (options.hangTimeout !== '300000') {
        cliOverrides.processHangTimeoutMs = parseInt(options.hangTimeout, 10);
      }
      if (options.autoResume === false) {
        cliOverrides.autoResume = false;
      }
      if (options.maxResumes !== '3') {
        cliOverrides.maxResumeAttempts = parseInt(options.maxResumes, 10);
      }
      if (options.resumePrompt) {
        cliOverrides.resumePrompt = options.resumePrompt;
      }
      if (options.logFile) {
        cliOverrides.logFile = options.logFile;
      }
      if (options.verbose) {
        cliOverrides.verbose = true;
      }

      const config = loadConfig(cliOverrides, options.config);
      const wrapper = new CcResilientWrapper(claudeArgs, config);
      const exitCode = await wrapper.run();
      process.exit(exitCode);
    });

  return program;
}

function showStatus(): void {
  const metadata = RecoveryManager.loadRecoveryMetadata();
  if (!metadata) {
    process.stderr.write('[cc-resilient] No recovery data found.\n');
    return;
  }

  process.stderr.write('[cc-resilient] Last recovery state:\n');
  process.stderr.write(`  Session ID:   ${metadata.sessionId ?? 'unknown'}\n`);
  process.stderr.write(`  Directory:    ${metadata.workingDirectory}\n`);
  process.stderr.write(`  Disconnected: ${metadata.timestamp}\n`);
  process.stderr.write(`  Reason:       ${metadata.disconnectReason}\n`);
  process.stderr.write(`  Resumes:      ${metadata.resumeCount}\n`);
  process.stderr.write(`  Args:         ${metadata.claudeArgs.join(' ')}\n`);
}
