// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { resolveAllowedRoots } from '../security.js';
import { STUDIO_SERVER_NAME, STUDIO_SERVER_VERSION } from '../studioServer.js';
import { runDoctorCommand, type DoctorProbeOptions } from './doctorCommand.js';
import { runUpgradeCommand } from './upgradeCommand.js';

export type CliSubcommand = 'serve' | 'doctor' | 'upgrade';

export interface ParsedCliArgs {
  readonly subcommand: CliSubcommand;
  readonly help: boolean;
  readonly version: boolean;
  readonly forceStdio: boolean;
  readonly live: boolean;
  readonly offline: boolean;
  readonly dryRun: boolean;
  readonly json: boolean;
  readonly workspace?: string;
  readonly rootsEnv?: string;
  readonly appHtmlPath?: string;
}

export interface CliRuntimeDeps {
  readonly stdout?: (chunk: string) => void;
  readonly stderr?: (chunk: string) => void;
  readonly isTTY?: boolean;
  readonly env?: NodeJS.ProcessEnv;
  readonly homeDir?: string;
  readonly doctorProbeOptions?: DoctorProbeOptions;
  readonly startStdioServer?: (config: {
    readonly allowedRoots: readonly string[];
    readonly appHtmlPath?: string;
  }) => Promise<void>;
}

interface MutableCliState {
  subcommand: CliSubcommand;
  help: boolean;
  version: boolean;
  forceStdio: boolean;
  live: boolean;
  offline: boolean;
  dryRun: boolean;
  json: boolean;
  workspace?: string;
  rootsEnv?: string;
  appHtmlPath?: string;
}

const FLAG_WORKSPACE = '--workspace';
const FLAG_ROOTS = '--roots';
const FLAG_APP_HTML = '--app-html';
const VALUE_FLAGS = new Set<string>([FLAG_WORKSPACE, FLAG_ROOTS, FLAG_APP_HTML]);
const SUBCOMMANDS = new Set<string>(['serve', 'doctor', 'upgrade']);

const ALLOWED_FLAGS_BY_SUBCOMMAND: Readonly<Record<CliSubcommand, ReadonlySet<string>>> = {
  serve: new Set([
    '--help',
    '-h',
    '--version',
    '-v',
    '--stdio',
    FLAG_WORKSPACE,
    FLAG_ROOTS,
    FLAG_APP_HTML,
  ]),
  doctor: new Set([
    '--help',
    '-h',
    '--live',
    '--offline',
    '--json',
    FLAG_WORKSPACE,
    FLAG_ROOTS,
    FLAG_APP_HTML,
  ]),
  upgrade: new Set(['--help', '-h', '--dry-run', '--json']),
};

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

function createInitialState(subcommand: CliSubcommand): MutableCliState {
  return {
    subcommand,
    help: false,
    version: false,
    forceStdio: false,
    live: false,
    offline: false,
    dryRun: false,
    json: false,
  };
}

function extractSubcommand(args: readonly string[]): {
  readonly subcommand: CliSubcommand;
  readonly rest: readonly string[];
} {
  if (args.length === 0 || args[0].startsWith('-')) {
    return { subcommand: 'serve', rest: args };
  }
  const first = args[0];
  if (!SUBCOMMANDS.has(first)) {
    throw new CliUsageError(`Unknown subcommand '${first}'. Run '${STUDIO_SERVER_NAME} --help'.`);
  }
  return { subcommand: first as CliSubcommand, rest: args.slice(1) };
}

function readRequiredFlagValue(args: readonly string[], index: number, flag: string): string {
  if (index + 1 >= args.length || args[index + 1].startsWith('-')) {
    throw new CliUsageError(`Missing value for option '${flag}'.`);
  }
  return args[index + 1];
}

const BOOL_FLAG_HANDLERS = new Map<string, (state: MutableCliState) => void>([
  [
    '--help',
    (s) => {
      s.help = true;
    },
  ],
  [
    '-h',
    (s) => {
      s.help = true;
    },
  ],
  [
    '--version',
    (s) => {
      s.version = true;
    },
  ],
  [
    '-v',
    (s) => {
      s.version = true;
    },
  ],
  [
    '--stdio',
    (s) => {
      s.forceStdio = true;
    },
  ],
  [
    '--live',
    (s) => {
      s.live = true;
    },
  ],
  [
    '--offline',
    (s) => {
      s.offline = true;
    },
  ],
  [
    '--dry-run',
    (s) => {
      s.dryRun = true;
    },
  ],
  [
    '--json',
    (s) => {
      s.json = true;
    },
  ],
]);

function applyValueFlag(state: MutableCliState, flag: string, value: string): void {
  if (flag === FLAG_WORKSPACE) {
    state.workspace = value;
  } else if (flag === FLAG_ROOTS) {
    state.rootsEnv = value;
  } else {
    state.appHtmlPath = value;
  }
}

function applyCliToken(args: readonly string[], index: number, state: MutableCliState): number {
  const token = args[index];
  if (!ALLOWED_FLAGS_BY_SUBCOMMAND[state.subcommand].has(token)) {
    throw new CliUsageError(`Unknown option '${token}' for '${state.subcommand}'.`);
  }
  if (VALUE_FLAGS.has(token)) {
    applyValueFlag(state, token, readRequiredFlagValue(args, index, token));
    return 1;
  }
  const handler = BOOL_FLAG_HANDLERS.get(token);
  if (handler !== undefined) {
    handler(state);
  }
  return 0;
}

const HELP_OPTION_LINE = '  -h, --help         Show this help message and exit';

export function parseCliArgs(args: readonly string[]): ParsedCliArgs {
  const { subcommand, rest } = extractSubcommand(args);
  const state = createInitialState(subcommand);
  for (let i = 0; i < rest.length; i += 1) {
    i += applyCliToken(rest, i, state);
  }
  return state;
}

export function renderDoctorHelpText(): string {
  return [
    `${STUDIO_SERVER_NAME} doctor — Local runtime check and optional SSRF-guarded npm update check`,
    '',
    'Usage:',
    '  qa-11x-ui doctor [--live] [--offline] [--json] [--workspace <dir>] [--roots <list>]',
    '',
    'Options:',
    '  --live             Query registry.npmjs.org/@sinfallas/qa-11x-ui/latest (SSRF-guarded)',
    '  --offline          Force zero external egress (also honored via QA_OFFLINE=1)',
    '  --json             Emit structured JSON report (default output format)',
    '  --workspace <dir>  Default read-only workspace directory',
    '  --roots <list>     Path-delimiter separated allowed roots',
    '  --app-html <file>  Optional path to single-file studio.html bundle',
    HELP_OPTION_LINE,
  ].join('\n');
}

export function renderUpgradeHelpText(): string {
  return [
    `${STUDIO_SERVER_NAME} upgrade — Safely purge cached @sinfallas/qa-11x-ui entries under ~/.npm/_npx`,
    '',
    'Usage:',
    '  qa-11x-ui upgrade [--dry-run] [--json]',
    '',
    'Options:',
    '  --dry-run          Preview targeted ~/.npm/_npx cache paths without deleting anything',
    '  --json             Emit structured JSON report',
    HELP_OPTION_LINE,
  ].join('\n');
}

export function renderCliHelpText(): string {
  return [
    `${STUDIO_SERVER_NAME} v${STUDIO_SERVER_VERSION} — Read-Only QA-11X MCP App (SEP-1865)`,
    '',
    'Usage:',
    '  qa-11x-ui [--workspace <dir>] [--roots <dir1:dir2>] [--stdio]',
    '  qa-11x-ui doctor [--live] [--offline] [--json]',
    '  qa-11x-ui upgrade [--dry-run] [--json]',
    '',
    'Subcommands:',
    '  serve              Start MCP stdio transport (default when no subcommand is given; 100% offline)',
    '  doctor             Verify local bundle/roots and optionally check npm updates (--live)',
    '  upgrade            Purge stale ~/.npm/_npx cache for @sinfallas/qa-11x-ui (zero subprocesses)',
    '',
    'Options:',
    '  --workspace <dir>  Default read-only workspace directory (default: cwd)',
    '  --roots <list>     Colon-separated allowed roots (overrides QA11X_WORKSPACE_ROOTS)',
    '  --app-html <file>  Optional path to single-file studio.html bundle',
    '  --stdio            Force MCP stdio transport even on an interactive TTY',
    '  -v, --version      Print server version and exit',
    HELP_OPTION_LINE,
  ].join('\n');
}

function renderHelpForSubcommand(subcommand: CliSubcommand): string {
  if (subcommand === 'doctor') {
    return renderDoctorHelpText();
  }
  if (subcommand === 'upgrade') {
    return renderUpgradeHelpText();
  }
  return renderCliHelpText();
}

function shouldShowInteractiveHelp(parsed: ParsedCliArgs, isTTY: boolean): boolean {
  return parsed.subcommand === 'serve' && isTTY && !parsed.forceStdio;
}

async function dispatchDoctor(
  parsed: ParsedCliArgs,
  deps: CliRuntimeDeps,
  stdout: (chunk: string) => void
): Promise<number> {
  const result = await runDoctorCommand({
    live: parsed.live,
    offline: parsed.offline,
    workspace: parsed.workspace,
    rootsEnv: parsed.rootsEnv,
    appHtmlPath: parsed.appHtmlPath,
    env: deps.env,
    ...deps.doctorProbeOptions,
  });
  stdout(result.output);
  return result.exitCode;
}

function dispatchUpgrade(
  parsed: ParsedCliArgs,
  deps: CliRuntimeDeps,
  stdout: (chunk: string) => void,
  stderr: (chunk: string) => void
): number {
  const result = runUpgradeCommand({
    dryRun: parsed.dryRun,
    json: parsed.json,
    homeDir: deps.homeDir,
  });
  if (result.isError === true) {
    stderr(result.output);
  } else {
    stdout(result.output);
  }
  return result.exitCode;
}

async function dispatchServe(
  parsed: ParsedCliArgs,
  deps: CliRuntimeDeps,
  stdout: (chunk: string) => void
): Promise<number> {
  if (shouldShowInteractiveHelp(parsed, deps.isTTY === true)) {
    stdout(`${renderCliHelpText()}\n`);
    return 0;
  }
  const env = deps.env ?? process.env;
  const allowedRoots = resolveAllowedRoots(
    parsed.workspace,
    parsed.rootsEnv ?? env.QA11X_WORKSPACE_ROOTS
  );
  if (deps.startStdioServer !== undefined) {
    await deps.startStdioServer({ allowedRoots, appHtmlPath: parsed.appHtmlPath });
  }
  return 0;
}

async function executeParsedCli(
  parsed: ParsedCliArgs,
  deps: CliRuntimeDeps,
  io: { readonly stdout: (chunk: string) => void; readonly stderr: (chunk: string) => void }
): Promise<number> {
  if (parsed.version) {
    io.stdout(`${STUDIO_SERVER_NAME} ${STUDIO_SERVER_VERSION}\n`);
    return 0;
  }
  if (parsed.help) {
    io.stdout(`${renderHelpForSubcommand(parsed.subcommand)}\n`);
    return 0;
  }
  if (parsed.subcommand === 'doctor') {
    return dispatchDoctor(parsed, deps, io.stdout);
  }
  if (parsed.subcommand === 'upgrade') {
    return dispatchUpgrade(parsed, deps, io.stdout, io.stderr);
  }
  return dispatchServe(parsed, deps, io.stdout);
}

function formatCliError(err: unknown): { readonly exitCode: number; readonly line: string } {
  const message = err instanceof Error ? err.message : String(err);
  return {
    exitCode: err instanceof CliUsageError ? 2 : 1,
    line: `[${STUDIO_SERVER_NAME}] ${message}\n`,
  };
}

function resolveCliIo(deps: CliRuntimeDeps): {
  readonly stdout: (chunk: string) => void;
  readonly stderr: (chunk: string) => void;
} {
  return {
    stdout: deps.stdout ?? ((chunk: string) => process.stdout.write(chunk)),
    stderr: deps.stderr ?? ((chunk: string) => process.stderr.write(chunk)),
  };
}

export async function runCli(argv: readonly string[], deps: CliRuntimeDeps = {}): Promise<number> {
  const io = resolveCliIo(deps);
  try {
    const parsed = parseCliArgs(argv);
    return await executeParsedCli(parsed, deps, io);
  } catch (err: unknown) {
    const formatted = formatCliError(err);
    io.stderr(formatted.line);
    return formatted.exitCode;
  }
}
