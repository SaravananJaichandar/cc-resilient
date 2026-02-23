#!/usr/bin/env node
import { createCli } from './cli.js';

const program = createCli();
program.parseAsync(process.argv).catch((err: Error) => {
  process.stderr.write(`[cc-resilient] Fatal error: ${err.message}\n`);
  process.exit(1);
});
