// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  isPathContained,
  isPlainRecord,
  parseJsonSafe,
  PathContainmentError,
  readContainedTextFile,
  redactSensitiveText,
} from '../security.js';
import { STUDIO_SERVER_NAME, STUDIO_SERVER_VERSION } from '../studioServer.js';

const PKG_SCOPE = '@sinfallas';
const PKG_NAME = 'qa-11x-ui';
const FULL_PKG_NAME = `${PKG_SCOPE}/${PKG_NAME}`;
const NODE_MODULES_DIR = 'node_modules';
const PACKAGE_JSON_FILE = 'package.json';
const BIN_DIR = '.bin';

export const UPGRADE_COMMAND_HINT = 'npx -y @sinfallas/qa-11x-ui@latest --version';
export const UPGRADE_RELOAD_NOTICE =
  'Restart or reload the qa-11x-ui MCP server in your IDE (active stdio processes keep previous modules in memory until reloaded).';
export const UPGRADE_PLUGIN_NOTICE =
  'If installed as an Antigravity plugin (.antigravity-plugin), update through your host plugin manager instead of npx.';

export interface UpgradeCommandOptions {
  readonly dryRun?: boolean;
  readonly json?: boolean;
  readonly homeDir?: string;
}

export interface UpgradeReport {
  readonly server_name: string;
  readonly version: string;
  readonly home_dir: string;
  readonly dry_run: boolean;
  readonly targeted_paths: readonly string[];
  readonly removed_paths: readonly string[];
  readonly upgrade_command: string;
  readonly reload_notice: string;
  readonly plugin_notice: string;
}

export interface UpgradeCommandResult {
  readonly exitCode: number;
  readonly output: string;
  readonly report?: UpgradeReport;
  readonly isError?: boolean;
}

function resolveSafeHomeDir(homeDirOverride?: string): string {
  const raw = (homeDirOverride ?? os.homedir()).normalize('NFKC').trim();
  if (raw.length === 0 || raw.includes('\0')) {
    throw new PathContainmentError('Home directory path is empty or invalid (SEC-PATH-01).');
  }
  const abs = path.resolve(raw);
  return fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
}

function assertNonSymlinkEntry(entryPath: string, label: string): fs.Stats | null {
  const lstat = fs.lstatSync(entryPath, { throwIfNoEntry: false });
  if (lstat === undefined) {
    return null;
  }
  if (lstat.isSymbolicLink()) {
    throw new PathContainmentError(`Symlink rejected in ${label} (SEC-PATH-01).`);
  }
  return lstat;
}

function resolveContainedRealDir(parentReal: string, childPath: string, label: string): string {
  const real = fs.realpathSync(childPath);
  if (!isPathContained(parentReal, real)) {
    throw new PathContainmentError(`Path escapes ${label} (SEC-PATH-01).`);
  }
  return real;
}

function assertExistingNonSymlinkDir(entryPath: string, label: string): boolean {
  const stat = assertNonSymlinkEntry(entryPath, label);
  return stat !== null && stat.isDirectory();
}

function resolveExistingNpxRoot(homeReal: string): string | null {
  const npmDir = path.join(homeReal, '.npm');
  if (!assertExistingNonSymlinkDir(npmDir, 'npm cache')) {
    return null;
  }
  const npxDir = path.join(npmDir, '_npx');
  if (!assertExistingNonSymlinkDir(npxDir, '_npx cache')) {
    return null;
  }
  return resolveContainedRealDir(homeReal, npxDir, 'home directory');
}

function hasNonEmptySection(record: Record<string, unknown>, key: string): boolean {
  const val = record[key];
  return isPlainRecord(val) && Object.keys(val).length > 0;
}

function hasOnlyTargetDependency(deps: unknown): boolean {
  if (!isPlainRecord(deps)) {
    return false;
  }
  const keys = Object.keys(deps);
  return keys.length === 1 && keys[0] === FULL_PKG_NAME;
}

function hasExtraDependencySections(record: Record<string, unknown>): boolean {
  return (
    hasNonEmptySection(record, 'devDependencies') ||
    hasNonEmptySection(record, 'optionalDependencies')
  );
}

function isExclusiveQa11xUiHash(hashDirReal: string): boolean {
  const readRes = readContainedTextFile(hashDirReal, PACKAGE_JSON_FILE);
  if (!readRes.ok) {
    return false;
  }
  const parsed = parseJsonSafe(readRes.content);
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    return false;
  }
  return (
    hasOnlyTargetDependency(parsed.value.dependencies) && !hasExtraDependencySections(parsed.value)
  );
}

function validateNonEscapingLinkTarget(linkPath: string, containerReal: string): void {
  const rawTarget = fs.readlinkSync(linkPath);
  const resolvedTarget = path.resolve(path.dirname(linkPath), rawTarget);
  if (!isPathContained(containerReal, resolvedTarget)) {
    throw new PathContainmentError('Symlink target escapes _npx cache boundary (SEC-PATH-01).');
  }
}

function resolveOptionalBinTarget(hashDirReal: string): string | null {
  const binDir = path.join(hashDirReal, NODE_MODULES_DIR, BIN_DIR);
  if (!assertExistingNonSymlinkDir(binDir, '_npx .bin directory')) {
    return null;
  }
  const binPath = path.join(binDir, PKG_NAME);
  const binStat = fs.lstatSync(binPath, { throwIfNoEntry: false });
  if (binStat === undefined) {
    return null;
  }
  if (binStat.isSymbolicLink()) {
    validateNonEscapingLinkTarget(binPath, hashDirReal);
  }
  return binPath;
}

function resolveSafePackageDir(hashDirReal: string): string | null {
  const nmDir = path.join(hashDirReal, NODE_MODULES_DIR);
  if (!assertExistingNonSymlinkDir(nmDir, '_npx node_modules')) {
    return null;
  }
  const scopeDir = path.join(nmDir, PKG_SCOPE);
  if (!assertExistingNonSymlinkDir(scopeDir, '_npx scope directory')) {
    return null;
  }
  const pkgDir = path.join(scopeDir, PKG_NAME);
  if (!assertExistingNonSymlinkDir(pkgDir, '_npx package directory')) {
    return null;
  }
  return resolveContainedRealDir(hashDirReal, pkgDir, '_npx hash directory');
}

function buildPartialHashTargets(hashDirReal: string, pkgDir: string): string[] {
  const binTarget = resolveOptionalBinTarget(hashDirReal);
  return binTarget !== null ? [pkgDir, binTarget] : [pkgDir];
}

function collectTargetsInHashDir(npxReal: string, hashDirName: string): string[] {
  const hashDirPath = path.join(npxReal, hashDirName);
  if (!assertExistingNonSymlinkDir(hashDirPath, '_npx hash entry')) {
    return [];
  }
  const hashDirReal = resolveContainedRealDir(npxReal, hashDirPath, '_npx cache');
  const pkgDir = resolveSafePackageDir(hashDirReal);
  if (pkgDir === null) {
    return [];
  }
  return isExclusiveQa11xUiHash(hashDirReal)
    ? [hashDirReal]
    : buildPartialHashTargets(hashDirReal, pkgDir);
}

function collectNpxRemovalTargets(homeReal: string): string[] {
  const npxReal = resolveExistingNpxRoot(homeReal);
  if (npxReal === null) {
    return [];
  }
  const targets: string[] = [];
  const entries = fs.readdirSync(npxReal, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    targets.push(...collectTargetsInHashDir(npxReal, entry.name));
  }
  return targets;
}

function pruneTargets(targets: readonly string[], dryRun: boolean): string[] {
  if (dryRun) {
    return [];
  }
  const removed: string[] = [];
  for (const targetPath of targets) {
    fs.rmSync(targetPath, { recursive: true, force: true });
    removed.push(targetPath);
  }
  return removed;
}

function formatUpgradeText(report: UpgradeReport): string {
  const modeLabel = report.dry_run ? 'DRY-RUN' : 'APPLIED';
  const itemLabel = report.dry_run ? 'target' : 'removed';
  const lines: string[] = [
    `[${STUDIO_SERVER_NAME} upgrade | ${modeLabel}] targets=${report.targeted_paths.length} | removed=${report.removed_paths.length}`,
  ];
  for (const target of report.targeted_paths) {
    lines.push(`  - ${itemLabel}: ${target}`);
  }
  lines.push(`  Next: ${report.upgrade_command}`);
  lines.push(`  Notice: ${report.reload_notice}`);
  lines.push(`  Plugin: ${report.plugin_notice}`);
  return `${lines.join('\n')}\n`;
}

function executeUpgrade(options: UpgradeCommandOptions): UpgradeCommandResult {
  const dryRun = options.dryRun === true;
  const homeReal = resolveSafeHomeDir(options.homeDir);
  const targetedPaths = collectNpxRemovalTargets(homeReal);
  const removedPaths = pruneTargets(targetedPaths, dryRun);
  const report: UpgradeReport = {
    server_name: STUDIO_SERVER_NAME,
    version: STUDIO_SERVER_VERSION,
    home_dir: redactSensitiveText(homeReal),
    dry_run: dryRun,
    targeted_paths: targetedPaths.map((p) => redactSensitiveText(p)),
    removed_paths: removedPaths.map((p) => redactSensitiveText(p)),
    upgrade_command: UPGRADE_COMMAND_HINT,
    reload_notice: UPGRADE_RELOAD_NOTICE,
    plugin_notice: UPGRADE_PLUGIN_NOTICE,
  };
  const output =
    options.json === true ? `${JSON.stringify(report, null, 2)}\n` : formatUpgradeText(report);
  return { exitCode: 0, output, report };
}

export function runUpgradeCommand(options: UpgradeCommandOptions = {}): UpgradeCommandResult {
  try {
    return executeUpgrade(options);
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 1,
      output: `[${STUDIO_SERVER_NAME} upgrade] ${redactSensitiveText(raw)}\n`,
      isError: true,
    };
  }
}
