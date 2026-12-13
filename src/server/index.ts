#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { resolveAllowedRoots } from './security.js';
import { createStudioServer, STUDIO_SERVER_NAME, STUDIO_SERVER_VERSION } from './studioServer.js';

export interface ParsedCliArgs {
  readonly help: boolean;
  readonly version: boolean;
  readonly forceStdio: boolean;
  readonly workspace?: string;
  readonly rootsEnv?: string;
  readonly appHtmlPath?: string;
}

function readFlagValue(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) {
    return undefined;
  }
  const next = args[idx + 1];
  return next && !next.startsWith('-') ? next : undefined;
}

function hasAnyFlag(args: readonly string[], flags: readonly string[]): boolean {
  return flags.some((flag) => args.includes(flag));
}

export function parseCliArgs(args: readonly string[]): ParsedCliArgs {
  return {
    help: hasAnyFlag(args, ['--help', '-h']),
    version: hasAnyFlag(args, ['--version', '-v']),
    forceStdio: args.includes('--stdio'),
    workspace: readFlagValue(args, '--workspace'),
    rootsEnv: readFlagValue(args, '--roots'),
    appHtmlPath: readFlagValue(args, '--app-html'),
  };
}

export function renderCliHelpText(): string {
  return [
    `${STUDIO_SERVER_NAME} v${STUDIO_SERVER_VERSION} — Read-Only QA-11X MCP App (SEP-1865)`,
    '',
    'Usage:',
    '  qa-11x-ui [--workspace <dir>] [--roots <dir1:dir2>] [--stdio]',
    '',
    'Options:',
    '  --workspace <dir>  Default read-only workspace directory (default: cwd)',
    '  --roots <list>     Colon-separated allowed roots (overrides QA11X_WORKSPACE_ROOTS)',
    '  --app-html <file>  Optional path to single-file studio.html bundle',
    '  --stdio            Force MCP stdio transport even on an interactive TTY',
    '  -v, --version      Print server version and exit',
    '  -h, --help         Show this help message and exit',
  ].join('\n');
}

function shouldShowInteractiveHelp(parsed: ParsedCliArgs): boolean {
  return parsed.help || (Boolean(process.stdin.isTTY) && !parsed.forceStdio);
}

async function main(): Promise<void> {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.version) {
    process.stdout.write(`${STUDIO_SERVER_NAME} ${STUDIO_SERVER_VERSION}\n`);
    return;
  }
  if (shouldShowInteractiveHelp(parsed)) {
    process.stdout.write(`${renderCliHelpText()}\n`);
    return;
  }
  const allowedRoots = resolveAllowedRoots(
    parsed.workspace,
    parsed.rootsEnv ?? process.env.QA11X_WORKSPACE_ROOTS
  );
  const server = createStudioServer({
    allowedRoots,
    appHtmlPath: parsed.appHtmlPath,
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`[qa-11x-ui] Fatal startup error: ${message}\n`);
  process.exit(1);
});
