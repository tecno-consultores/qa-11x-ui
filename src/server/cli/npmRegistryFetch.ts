// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as dns from 'node:dns';
import * as https from 'node:https';
import type * as http from 'node:http';
import * as tls from 'node:tls';
import { STUDIO_SERVER_NAME, STUDIO_SERVER_VERSION } from '../studioServer.js';
import { isBlockedNonPublicIp } from './ipGuard.js';

export const NPM_REGISTRY_HOST = 'registry.npmjs.org';
export const NPM_REGISTRY_ORIGIN = `https://${NPM_REGISTRY_HOST}`;
export const NPM_PACKAGE_LATEST_PATH = '/@sinfallas/qa-11x-ui/latest';
export const NPM_PACKAGE_LATEST_URL = `${NPM_REGISTRY_ORIGIN}${NPM_PACKAGE_LATEST_PATH}`;
export const MAX_NPM_REGISTRY_BYTES = 64 * 1024;
export const DEFAULT_NPM_TIMEOUT_MS = 5_000;
export const MAX_NPM_REDIRECTS = 1;

const DEFAULT_USER_AGENT = `${STUDIO_SERVER_NAME}/${STUDIO_SERVER_VERSION}`;
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);
const SENSITIVE_REDIRECT_HEADERS: ReadonlySet<string> = new Set([
  'authorization',
  'cookie',
  'x-api-key',
  'apikey',
]);

export type NpmSecurityErrorCode =
  'HTTPS_REQUIRED' | 'SSRF_BLOCKED' | 'RESPONSE_TOO_LARGE' | 'INVALID_CONFIG';

export class NpmRegistrySecurityError extends Error {
  public readonly code: NpmSecurityErrorCode;

  constructor(code: NpmSecurityErrorCode, message: string) {
    super(message);
    this.name = 'NpmRegistrySecurityError';
    this.code = code;
  }
}

export interface DnsAddressRecord {
  readonly address: string;
}

export type DnsLookupAllFn = (hostname: string) => Promise<readonly DnsAddressRecord[]>;

export interface SafeNpmFetchOptions {
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
  readonly maxRedirects?: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly fetchFn?: typeof fetch;
  readonly dnsLookupFn?: DnsLookupAllFn;
}

export interface SafeNpmFetchResult {
  readonly status: number;
  readonly body: string;
}

interface NpmTransportResponse {
  readonly status: number;
  readonly location: string | null;
  readonly body: ReadableStream<Uint8Array> | null;
  readonly readText: () => Promise<string>;
  readonly cancel: () => Promise<void>;
}

function assertCleanUrlInput(rawUrl: string, trimmed: string): void {
  if (trimmed.length === 0 || CONTROL_CHAR_RE.test(rawUrl) || CONTROL_CHAR_RE.test(trimmed)) {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      'External registry URL is empty or contains control characters.'
    );
  }
}

function extractRawPathBeforeNormalization(rawUrl: string): string {
  const schemeIdx = rawUrl.indexOf('://');
  const afterScheme = schemeIdx === -1 ? rawUrl : rawUrl.slice(schemeIdx + 3);
  const slashIdx = afterScheme.indexOf('/');
  return slashIdx === -1 ? '' : afterScheme.slice(slashIdx);
}

const FORBIDDEN_PATH_TOKENS: readonly string[] = Object.freeze(['..', '%2e', '%2f', '%5c', '\\']);

function hasPathTraversalToken(rawPath: string): boolean {
  const lower = rawPath.toLowerCase();
  return FORBIDDEN_PATH_TOKENS.some((token) => lower.includes(token));
}

function assertNoPathTraversal(rawPath: string): void {
  if (hasPathTraversalToken(rawPath)) {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      'External registry URL contains forbidden path traversal tokens.'
    );
  }
}

function parseUrlStrict(rawUrl: string): URL {
  try {
    return new URL(rawUrl);
  } catch {
    throw new NpmRegistrySecurityError('SSRF_BLOCKED', 'External registry URL is malformed.');
  }
}

function assertNoCredentialsOrNonDefaultPort(parsed: URL): void {
  if (parsed.username !== '' || parsed.password !== '') {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      'External registry URL must not contain userinfo credentials.'
    );
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      'External registry URL must use default HTTPS port 443.'
    );
  }
}

function assertHttpsRegistryProtocol(parsed: URL): void {
  if (parsed.protocol !== 'https:') {
    throw new NpmRegistrySecurityError(
      'HTTPS_REQUIRED',
      'Only HTTPS protocol is permitted for npm registry checks.'
    );
  }
  assertNoCredentialsOrNonDefaultPort(parsed);
}

function isExactAllowedNpmUrl(parsed: URL): boolean {
  return (
    parsed.hostname.toLowerCase() === NPM_REGISTRY_HOST &&
    parsed.pathname === NPM_PACKAGE_LATEST_PATH &&
    parsed.search === '' &&
    parsed.hash === ''
  );
}

export function assertAllowedNpmRegistryUrl(rawUrl: string = NPM_PACKAGE_LATEST_URL): URL {
  const candidate = rawUrl.normalize('NFKC').trim();
  assertCleanUrlInput(rawUrl, candidate);
  assertNoPathTraversal(extractRawPathBeforeNormalization(candidate));
  const parsed = parseUrlStrict(candidate);
  assertHttpsRegistryProtocol(parsed);
  if (!isExactAllowedNpmUrl(parsed)) {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      `External URL '${parsed.origin}${parsed.pathname}' is outside the npm registry allowlist.`
    );
  }
  return parsed;
}

/* v8 ignore next 3 */
async function defaultDnsLookupAll(hostname: string): Promise<readonly DnsAddressRecord[]> {
  return dns.promises.lookup(hostname, { all: true });
}

function hasBlockedResolvedRecord(records: readonly DnsAddressRecord[]): boolean {
  return records.length === 0 || records.some((r) => isBlockedNonPublicIp(r.address));
}

async function assertResolvedDnsPublic(
  url: URL,
  options: SafeNpmFetchOptions
): Promise<readonly DnsAddressRecord[]> {
  if (options.fetchFn !== undefined && options.dnsLookupFn === undefined) {
    throw new NpmRegistrySecurityError(
      'INVALID_CONFIG',
      'safeNpmRegistryFetch requires dnsLookupFn whenever a custom fetchFn is injected (anti-SSRF).'
    );
  }
  const lookup = options.dnsLookupFn ?? defaultDnsLookupAll;
  const records = await lookup(url.hostname).catch(() => {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      `DNS resolution failed for external host '${url.hostname}'.`
    );
  });
  if (hasBlockedResolvedRecord(records)) {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      `DNS resolved '${url.hostname}' to a blocked non-public IP address.`
    );
  }
  return records;
}

function stripSensitiveRedirectHeaders(
  headers: Readonly<Record<string, string>> | undefined
): Readonly<Record<string, string>> | undefined {
  if (headers === undefined) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!SENSITIVE_REDIRECT_HEADERS.has(key.toLowerCase())) {
      out[key] = value;
    }
  }
  return out;
}

function buildRequestHeaders(
  headers: Readonly<Record<string, string>> | undefined
): Record<string, string> {
  return {
    'user-agent': DEFAULT_USER_AGENT,
    accept: 'application/json',
    ...headers,
  };
}

function adaptFetchResponse(response: Response): NpmTransportResponse {
  return {
    status: response.status,
    location: response.headers.get('location'),
    body: response.body,
    readText: () => response.text(),
    cancel: async () => {
      await response.body?.cancel().catch(() => undefined);
    },
  };
}

/* v8 ignore start */
function incomingMessageToWebStream(res: http.IncomingMessage): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      res.on('data', (chunk: Buffer | string) => {
        const bytes = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
        controller.enqueue(new Uint8Array(bytes));
      });
      res.on('end', () => controller.close());
      res.on('error', (err) => controller.error(err));
    },
    cancel() {
      res.destroy();
    },
  });
}

function requestWithPinnedIp(
  url: URL,
  pinnedAddress: string,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<NpmTransportResponse> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        protocol: 'https:',
        hostname: url.hostname,
        port: 443,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers,
        signal,
        createConnection: () =>
          tls.connect({
            host: pinnedAddress,
            port: 443,
            servername: url.hostname,
            rejectUnauthorized: true,
          }),
      },
      (res) => {
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        resolve({
          status: res.statusCode ?? 0,
          location,
          body: incomingMessageToWebStream(res),
          readText: () => Promise.resolve(''),
          cancel: () => {
            res.destroy();
            return Promise.resolve();
          },
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}
/* v8 ignore stop */

export async function readStreamBounded(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  controller: AbortController
): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  const iterable = body as unknown as AsyncIterable<Uint8Array>;
  for await (const chunk of iterable) {
    const buf = Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      controller.abort();
      await body.cancel().catch(() => undefined);
      throw new NpmRegistrySecurityError(
        'RESPONSE_TOO_LARGE',
        `External registry response exceeded ${maxBytes} bytes.`
      );
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readBoundedResponseBody(
  response: NpmTransportResponse,
  maxBytes: number,
  controller: AbortController
): Promise<string> {
  if (response.body !== null) {
    return readStreamBounded(response.body, maxBytes, controller);
  }
  const text = await response.readText();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new NpmRegistrySecurityError(
      'RESPONSE_TOO_LARGE',
      `External registry response exceeded ${maxBytes} bytes.`
    );
  }
  return text;
}

function resolveNextRedirectUrl(
  response: NpmTransportResponse,
  currentUrl: URL,
  redirectsLeft: number
): URL | null {
  if (!REDIRECT_STATUSES.has(response.status) || response.location === null) {
    return null;
  }
  if (redirectsLeft <= 0) {
    throw new NpmRegistrySecurityError(
      'SSRF_BLOCKED',
      'Maximum redirect depth exceeded for external registry URL.'
    );
  }
  let candidate: string;
  try {
    candidate = new URL(response.location, currentUrl).toString();
  } catch {
    throw new NpmRegistrySecurityError('SSRF_BLOCKED', 'Invalid redirect Location header.');
  }
  return assertAllowedNpmRegistryUrl(candidate);
}

function buildRedirectOptions(options: SafeNpmFetchOptions): SafeNpmFetchOptions {
  const cleaned = stripSensitiveRedirectHeaders(options.headers);
  return {
    ...options,
    ...(cleaned !== undefined ? { headers: cleaned } : {}),
  };
}

async function performSingleRequest(
  url: URL,
  pinnedAddress: string,
  options: SafeNpmFetchOptions,
  signal: AbortSignal
): Promise<NpmTransportResponse> {
  const headers = buildRequestHeaders(options.headers);
  if (options.fetchFn !== undefined) {
    const raw = await options.fetchFn(url.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers,
    });
    return adaptFetchResponse(raw);
  }
  return requestWithPinnedIp(url, pinnedAddress, headers, signal);
}

async function executeNpmRequest(
  url: URL,
  options: SafeNpmFetchOptions,
  controller: AbortController,
  redirectsLeft: number
): Promise<SafeNpmFetchResult> {
  const records = await assertResolvedDnsPublic(url, options);
  const response = await performSingleRequest(url, records[0].address, options, controller.signal);
  const nextUrl = resolveNextRedirectUrl(response, url, redirectsLeft);
  if (nextUrl !== null) {
    await response.cancel();
    return executeNpmRequest(nextUrl, buildRedirectOptions(options), controller, redirectsLeft - 1);
  }
  const maxBytes = options.maxBytes ?? MAX_NPM_REGISTRY_BYTES;
  const body = await readBoundedResponseBody(response, maxBytes, controller);
  return { status: response.status, body };
}

export async function safeNpmRegistryFetch(
  url: URL,
  options: SafeNpmFetchOptions = {}
): Promise<SafeNpmFetchResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_NPM_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? MAX_NPM_REDIRECTS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await executeNpmRequest(url, options, controller, maxRedirects);
  } finally {
    clearTimeout(timer);
  }
}
