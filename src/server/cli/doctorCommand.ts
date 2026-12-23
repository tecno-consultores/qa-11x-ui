// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isPathContained,
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  redactSensitiveText,
  resolveAllowedRoots,
} from '../security.js';
import { STUDIO_SERVER_NAME, STUDIO_SERVER_VERSION } from '../studioServer.js';
import {
  assertAllowedNpmRegistryUrl,
  DEFAULT_NPM_TIMEOUT_MS,
  MAX_NPM_REGISTRY_BYTES,
  NPM_PACKAGE_LATEST_URL,
  safeNpmRegistryFetch,
  type DnsLookupAllFn,
  type SafeNpmFetchOptions,
} from './npmRegistryFetch.js';

export const NPM_UPGRADE_COMMAND = 'npx -y @sinfallas/qa-11x-ui@latest upgrade';
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024;
const STRICT_SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export interface DoctorUpdateCheck {
  readonly status: 'up_to_date' | 'update_available' | 'error' | 'skipped_offline';
  readonly current_version: string;
  readonly latest_version?: string;
  readonly update_available: boolean;
  readonly upgrade_command?: string;
  readonly error?: string;
}

export interface DoctorReport {
  readonly server_name: string;
  readonly version: string;
  readonly node_version: string;
  readonly mode: 'live' | 'offline';
  readonly bundle_present: boolean;
  readonly bundle_bytes: number | null;
  readonly bundle_within_limit: boolean;
  readonly bundle_error?: string;
  readonly allowed_roots: readonly string[];
  readonly update_check: DoctorUpdateCheck;
}

export interface DoctorProbeOptions {
  readonly currentVersion?: string;
  readonly npmFetchFn?: typeof fetch;
  readonly npmDnsLookupFn?: DnsLookupAllFn;
  readonly npmTimeoutMs?: number;
  readonly npmUrl?: string;
}

export interface DoctorCommandOptions extends DoctorProbeOptions {
  readonly live?: boolean;
  readonly offline?: boolean;
  readonly workspace?: string;
  readonly rootsEnv?: string;
  readonly appHtmlPath?: string;
  readonly env?: NodeJS.ProcessEnv;
}

export interface DoctorCommandResult {
  readonly exitCode: number;
  readonly output: string;
  readonly report: DoctorReport;
}

interface BundleHealth {
  readonly present: boolean;
  readonly bytes: number | null;
  readonly withinLimit: boolean;
  readonly error?: string;
}

function defaultStudioHtmlPath(): string {
  const cliDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(cliDir, '..', '..', 'app', 'studio.html');
}

function resolveDirRealPath(dir: string): string | null {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    return null;
  }
  return fs.realpathSync(dir);
}

function collectAllowedHtmlDirs(allowedRoots: readonly string[]): string[] {
  const candidates = [path.dirname(defaultStudioHtmlPath()), ...allowedRoots];
  const resolved: string[] = [];
  for (const dir of candidates) {
    const real = resolveDirRealPath(dir);
    if (real !== null && !resolved.includes(real)) {
      resolved.push(real);
    }
  }
  return resolved;
}

function makeFailedBundleHealth(error: string): BundleHealth {
  return { present: false, bytes: null, withinLimit: false, error };
}

function readBundleInRoot(matchingRoot: string, absCandidate: string): BundleHealth {
  const readRes = readContainedTextFile(matchingRoot, absCandidate, MAX_BUNDLE_BYTES);
  if (!readRes.ok) {
    return makeFailedBundleHealth(readRes.message);
  }
  const withinLimit = readRes.bytes > 0 && readRes.bytes < MAX_BUNDLE_BYTES;
  return { present: true, bytes: readRes.bytes, withinLimit };
}

function inspectBundleHealth(htmlPath: string, allowedRoots: readonly string[]): BundleHealth {
  const clean = htmlPath.normalize('NFKC').trim();
  if (clean.length === 0 || clean.includes('\0')) {
    return makeFailedBundleHealth('Studio HTML path is empty or invalid (SEC-PATH-01).');
  }
  const absCandidate = path.resolve(clean);
  const matchingRoot = collectAllowedHtmlDirs(allowedRoots).find((root) =>
    isPathContained(root, absCandidate)
  );
  if (!matchingRoot) {
    return makeFailedBundleHealth(
      `Studio HTML path rejected outside allowed roots (SEC-PATH-01): ${redactSensitiveText(clean)}`
    );
  }
  return readBundleInRoot(matchingRoot, absCandidate);
}

export function parseSemverTuple(raw: string): readonly [number, number, number] | null {
  const match = STRICT_SEMVER_RE.exec(raw.trim());
  if (match === null) {
    return null;
  }
  return [
    Number.parseInt(match[1], 10),
    Number.parseInt(match[2], 10),
    Number.parseInt(match[3], 10),
  ];
}

function compareSemverTuples(
  latest: readonly [number, number, number],
  current: readonly [number, number, number]
): number {
  for (let i = 0; i < 3; i += 1) {
    const diff = latest[i] - current[i];
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

export function isNewerSemver(latest: string, current: string): boolean {
  const latestTuple = parseSemverTuple(latest);
  const currentTuple = parseSemverTuple(current);
  if (latestTuple === null || currentTuple === null) {
    return false;
  }
  return compareSemverTuples(latestTuple, currentTuple) > 0;
}

export function isOfflineRequested(
  offlineFlag: boolean,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (offlineFlag) {
    return true;
  }
  const raw = env.QA_OFFLINE?.trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

function extractErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function buildUpdateError(currentVersion: string, rawMessage: string): DoctorUpdateCheck {
  return {
    status: 'error',
    current_version: currentVersion,
    update_available: false,
    error: redactSensitiveText(rawMessage).slice(0, 200),
  };
}

function extractValidSemverField(body: string): string | null {
  const parsed = parseJsonSafe(body);
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    return null;
  }
  const version = parsed.value.version;
  if (typeof version !== 'string' || parseSemverTuple(version) === null) {
    return null;
  }
  return version.trim();
}

function buildUpdateComparison(currentVersion: string, latestVersion: string): DoctorUpdateCheck {
  if (isNewerSemver(latestVersion, currentVersion)) {
    return {
      status: 'update_available',
      current_version: currentVersion,
      latest_version: latestVersion,
      update_available: true,
      upgrade_command: NPM_UPGRADE_COMMAND,
    };
  }
  return {
    status: 'up_to_date',
    current_version: currentVersion,
    latest_version: latestVersion,
    update_available: false,
  };
}

function buildNpmFetchOptions(opts: DoctorProbeOptions): SafeNpmFetchOptions {
  return {
    timeoutMs: opts.npmTimeoutMs ?? DEFAULT_NPM_TIMEOUT_MS,
    maxBytes: MAX_NPM_REGISTRY_BYTES,
    headers: { accept: 'application/json' },
    ...(opts.npmFetchFn !== undefined ? { fetchFn: opts.npmFetchFn } : {}),
    ...(opts.npmDnsLookupFn !== undefined ? { dnsLookupFn: opts.npmDnsLookupFn } : {}),
  };
}

function evaluateNpmRegistryResponse(
  currentVersion: string,
  status: number,
  body: string
): DoctorUpdateCheck {
  if (status !== 200) {
    return buildUpdateError(currentVersion, `npm registry returned HTTP ${status}`);
  }
  const latestVersion = extractValidSemverField(body);
  if (latestVersion === null) {
    return buildUpdateError(currentVersion, 'Invalid npm registry version metadata.');
  }
  return buildUpdateComparison(currentVersion, latestVersion);
}

async function fetchLiveUpdateCheck(
  currentVersion: string,
  opts: DoctorProbeOptions
): Promise<DoctorUpdateCheck> {
  try {
    const validatedUrl = assertAllowedNpmRegistryUrl(opts.npmUrl ?? NPM_PACKAGE_LATEST_URL);
    const res = await safeNpmRegistryFetch(validatedUrl, buildNpmFetchOptions(opts));
    return evaluateNpmRegistryResponse(currentVersion, res.status, res.body);
  } catch (err: unknown) {
    return buildUpdateError(currentVersion, extractErrorMessage(err));
  }
}

export async function probeNpmUpdateCheck(
  offline: boolean,
  opts: DoctorProbeOptions = {}
): Promise<DoctorUpdateCheck> {
  const currentVersion = opts.currentVersion ?? STUDIO_SERVER_VERSION;
  if (offline) {
    return {
      status: 'skipped_offline',
      current_version: currentVersion,
      update_available: false,
    };
  }
  return fetchLiveUpdateCheck(currentVersion, opts);
}

function resolveDoctorRoots(options: DoctorCommandOptions, env: NodeJS.ProcessEnv): string[] {
  return resolveAllowedRoots(options.workspace, options.rootsEnv ?? env.QA11X_WORKSPACE_ROOTS);
}

function resolveDoctorHtmlPath(options: DoctorCommandOptions, env: NodeJS.ProcessEnv): string {
  return options.appHtmlPath ?? env.QA11X_UI_APP_HTML ?? defaultStudioHtmlPath();
}

function buildDoctorReport(
  version: string,
  skipNetwork: boolean,
  bundle: BundleHealth,
  details: { readonly allowedRoots: readonly string[]; readonly updateCheck: DoctorUpdateCheck }
): DoctorReport {
  return {
    server_name: STUDIO_SERVER_NAME,
    version,
    node_version: process.version,
    mode: skipNetwork ? 'offline' : 'live',
    bundle_present: bundle.present,
    bundle_bytes: bundle.bytes,
    bundle_within_limit: bundle.withinLimit,
    ...(bundle.error !== undefined ? { bundle_error: bundle.error } : {}),
    allowed_roots: details.allowedRoots.map((root) => redactSensitiveText(root)),
    update_check: details.updateCheck,
  };
}

function isBundleHealthy(bundle: BundleHealth): boolean {
  return bundle.present && bundle.withinLimit;
}

function shouldSkipLiveProbe(options: DoctorCommandOptions, env: NodeJS.ProcessEnv): boolean {
  return options.live !== true || isOfflineRequested(options.offline === true, env);
}

export async function runDoctorCommand(
  options: DoctorCommandOptions = {}
): Promise<DoctorCommandResult> {
  const env = options.env ?? process.env;
  const allowedRoots = resolveDoctorRoots(options, env);
  const bundle = inspectBundleHealth(resolveDoctorHtmlPath(options, env), allowedRoots);
  const skipNetwork = shouldSkipLiveProbe(options, env);
  const updateCheck = await probeNpmUpdateCheck(skipNetwork, options);
  const version = options.currentVersion ?? STUDIO_SERVER_VERSION;
  const report = buildDoctorReport(version, skipNetwork, bundle, { allowedRoots, updateCheck });
  const exitCode = isBundleHealthy(bundle) ? 0 : 1;
  return { exitCode, output: `${JSON.stringify(report, null, 2)}\n`, report };
}
