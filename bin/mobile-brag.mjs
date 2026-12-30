#!/usr/bin/env node
import { register } from 'tsx/esm/api';
register();
const { main } = await import('../src/cli.ts');
process.exitCode = await main(process.argv.slice(2));
// tesseract/remotion may keep handles open; everything is flushed by now.
process.exit();
