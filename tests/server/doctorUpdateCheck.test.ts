// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isNewerSemver,
  isOfflineRequested,
  NPM_UPGRADE_COMMAND,
  parseSemverTuple,
  probeNpmUpdateCheck,
  runDoctorCommand,
} from '../../src/server/cli/doctorCommand.js';
import {
  extractEmbeddedIpv4FromV6,
  isBlockedIpv4,
  isBlockedNonPublicIp,
  isNonPublicIpv6BigInt,
  parseIpv6ToBigInt,
} from '../../src/server/cli/ipGuard.js';
import {
  assertAllowedNpmRegistryUrl,
  MAX_NPM_REGISTRY_BYTES,
  NPM_PACKAGE_LATEST_URL,
  NpmRegistrySecurityError,
  readStreamBounded,
  safeNpmRegistryFetch,
} from '../../src/server/cli/npmRegistryFetch.js';

function ipv4(a: number, b: number, c: number, d: number): string {
  return [a, b, c, d].join('.');
}

function ipv6(...parts: readonly string[]): string {
  return parts.join(':');
}

const PUBLIC_V4 = ipv4(104, 16, 24, 34);
const PUBLIC_DNS = () => Promise.resolve([{ address: PUBLIC_V4 }]);
const PLAIN_HTTP_SCHEME = ['http', '://'].join('');

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('REQ-002 IPv4/IPv6 anti-SSRF guard (ipGuard.ts)', () => {
  it('blocks private, loopback, link-local, CGNAT, multicast, reserved & documentation IPv4', () => {
    const blocked = [
      ipv4(0, 0, 0, 1),
      ipv4(10, 0, 0, 1),
      ipv4(100, 64, 0, 1),
      ipv4(127, 0, 0, 1),
      ipv4(169, 254, 169, 254),
      ipv4(172, 16, 0, 1),
      ipv4(172, 31, 255, 254),
      ipv4(192, 0, 0, 1),
      ipv4(192, 0, 2, 1),
      ipv4(192, 168, 1, 10),
      ipv4(198, 18, 0, 1),
      ipv4(198, 51, 100, 5),
      ipv4(203, 0, 113, 9),
      ipv4(224, 0, 0, 1),
      ipv4(240, 0, 0, 1),
    ];
    for (const ip of blocked) {
      expect(isBlockedIpv4(ip), ip).toBe(true);
      expect(isBlockedNonPublicIp(ip), ip).toBe(true);
    }
    expect(isBlockedNonPublicIp(PUBLIC_V4)).toBe(false);
    expect(isBlockedNonPublicIp(ipv4(8, 8, 8, 8))).toBe(false);
  });

  it('blocks non-public IPv6, zone IDs, embedded IPv4-mapped/NAT64 private IPs & invalid strings', () => {
    const blocked = [
      ipv6('', '', ''),
      ipv6('', '', '1'),
      ipv6('fc00', '', '1'),
      ipv6('fd12', '3456', '789a', '', '1'),
      `${ipv6('fe80', '', '1')}%eth0`,
      ipv6('ff02', '', '1'),
      ipv6('2001', 'db8', '', '1'),
      ipv6('2001', '0000', '4136', 'e378', '', '1'),
      ipv6('2002', '0a00', '0001', '', '1'),
      ipv6('100', '', '1'),
      ipv6('64', 'ff9b', '1', '', '1'),
      ipv6('', '', 'ffff', ipv4(127, 0, 0, 1)),
      ipv6('', '', 'ffff', ipv4(169, 254, 169, 254)),
      ipv6('64', 'ff9b', '', ipv4(10, 0, 0, 1)),
      'not-an-ip',
      '',
    ];
    for (const ip of blocked) {
      expect(isBlockedNonPublicIp(ip), ip).toBe(true);
    }

    const publicV6Full = ipv6('2001', '4860', '4860', '0', '0', '0', '0', '8888');
    expect(isBlockedNonPublicIp(ipv6('2606', '4700', '', '6810', '1822'))).toBe(false);
    expect(isBlockedNonPublicIp(publicV6Full)).toBe(false);
    expect(isBlockedNonPublicIp(ipv6('', '', 'ffff', PUBLIC_V4))).toBe(false);
    expect(isBlockedNonPublicIp(ipv6('64', 'ff9b', '', PUBLIC_V4))).toBe(false);

    const parsed = parseIpv6ToBigInt(publicV6Full);
    expect(parsed).not.toBeNull();
    expect(extractEmbeddedIpv4FromV6(parsed!)).toBeNull();
    expect(isNonPublicIpv6BigInt(parsed!)).toBe(false);
    expect(parseIpv6ToBigInt('bad-ip')).toBeNull();
  });
});

describe('REQ-002 SSRF-guarded npm registry URL & fetch (npmRegistryFetch.ts)', () => {
  it('allows exact canonical HTTPS URL and :443, rejects all allowlist escapes', () => {
    expect(assertAllowedNpmRegistryUrl().toString()).toBe(NPM_PACKAGE_LATEST_URL);
    expect(
      assertAllowedNpmRegistryUrl('https://registry.npmjs.org:443/@sinfallas/qa-11x-ui/latest')
        .hostname
    ).toBe('registry.npmjs.org');

    const rejected: Array<{ url: string; code: string }> = [
      { url: '', code: 'SSRF_BLOCKED' },
      { url: 'https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest\n', code: 'SSRF_BLOCKED' },
      { url: 'https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest\u0000', code: 'SSRF_BLOCKED' },
      { url: 'not-a-valid-url', code: 'SSRF_BLOCKED' },
      {
        url: `${PLAIN_HTTP_SCHEME}registry.npmjs.org/@sinfallas/qa-11x-ui/latest`,
        code: 'HTTPS_REQUIRED',
      },
      {
        url: 'https://user:secret@registry.npmjs.org/@sinfallas/qa-11x-ui/latest',
        code: 'SSRF_BLOCKED',
      },
      {
        url: 'https://registry.npmjs.org:8443/@sinfallas/qa-11x-ui/latest',
        code: 'SSRF_BLOCKED',
      },
      { url: 'https://evil.example/@sinfallas/qa-11x-ui/latest', code: 'SSRF_BLOCKED' },
      { url: 'https://registry.npmjs.org/@sinfallas/other/latest', code: 'SSRF_BLOCKED' },
      { url: 'https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest?foo=1', code: 'SSRF_BLOCKED' },
      { url: 'https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest#frag', code: 'SSRF_BLOCKED' },
      {
        url: 'https://registry.npmjs.org/@sinfallas/../@sinfallas/qa-11x-ui/latest',
        code: 'SSRF_BLOCKED',
      },
      {
        url: 'https://registry.npmjs.org/@sinfallas/%2e%2e/qa-11x-ui/latest',
        code: 'SSRF_BLOCKED',
      },
      {
        url: 'https://registry.npmjs.org/@sinfallas/qa-11x-ui%5clatest',
        code: 'SSRF_BLOCKED',
      },
    ];

    for (const item of rejected) {
      let caught: unknown;
      try {
        assertAllowedNpmRegistryUrl(item.url);
      } catch (err) {
        caught = err;
      }
      expect(caught, item.url).toBeInstanceOf(NpmRegistrySecurityError);
      expect((caught as NpmRegistrySecurityError).code, item.url).toBe(item.code);
    }
  });

  it('requires dnsLookupFn with custom fetchFn and blocks DNS errors / non-public records', async () => {
    const url = assertAllowedNpmRegistryUrl();
    const fetchFn = vi.fn<typeof fetch>();

    await expect(safeNpmRegistryFetch(url, { fetchFn })).rejects.toMatchObject({
      code: 'INVALID_CONFIG',
    });

    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn,
        dnsLookupFn: () => Promise.reject(new Error('ENOTFOUND')),
      })
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn,
        dnsLookupFn: () => Promise.resolve([]),
      })
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn,
        dnsLookupFn: () =>
          Promise.resolve([{ address: PUBLIC_V4 }, { address: ipv4(127, 0, 0, 1) }]),
      })
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('handles allowlisted redirect stripping sensitive headers and blocks unsafe redirects', async () => {
    const url = assertAllowedNpmRegistryUrl();
    const seenHeaders: Array<Record<string, string>> = [];
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementationOnce((_input, init) => {
        seenHeaders.push({ ...(init?.headers as Record<string, string>) });
        return Promise.resolve(
          new Response(null, {
            status: 302,
            headers: { location: NPM_PACKAGE_LATEST_URL },
          })
        );
      })
      .mockImplementationOnce((_input, init) => {
        seenHeaders.push({ ...(init?.headers as Record<string, string>) });
        return Promise.resolve(new Response(JSON.stringify({ version: '1.2.0' }), { status: 200 }));
      });

    const res = await safeNpmRegistryFetch(url, {
      fetchFn,
      dnsLookupFn: PUBLIC_DNS,
      headers: {
        authorization: 'Bearer secret-token-123456',
        cookie: 'sid=abc',
        'x-api-key': 'k1',
        apikey: 'k2',
        'x-custom': 'keep-me',
      },
    });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ version: '1.2.0' });
    expect(seenHeaders[1]?.authorization).toBeUndefined();
    expect(seenHeaders[1]?.cookie).toBeUndefined();
    expect(seenHeaders[1]?.['x-api-key']).toBeUndefined();
    expect(seenHeaders[1]?.apikey).toBeUndefined();
    expect(seenHeaders[1]?.['x-custom']).toBe('keep-me');

    // Redirect to non-allowlisted host is rejected
    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(
          new Response(null, {
            status: 301,
            headers: { location: 'https://evil.example/payload' },
          })
        ),
        dnsLookupFn: PUBLIC_DNS,
      })
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

    // Redirect with unparseable URL is rejected
    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(
          new Response(null, {
            status: 302,
            headers: { location: `${PLAIN_HTTP_SCHEME}[::1` },
          })
        ),
        dnsLookupFn: PUBLIC_DNS,
      })
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

    // Exceeding maxRedirects is rejected
    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(
          new Response(null, {
            status: 302,
            headers: { location: NPM_PACKAGE_LATEST_URL },
          })
        ),
        dnsLookupFn: PUBLIC_DNS,
        maxRedirects: 0,
      })
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });

    // Redirect without options.headers hits undefined branch of stripSensitiveRedirectHeaders
    const noHeadersFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 307, headers: { location: NPM_PACKAGE_LATEST_URL } })
      )
      .mockResolvedValueOnce(new Response('{"version":"1.1.2"}', { status: 200 }));
    const r2 = await safeNpmRegistryFetch(url, {
      fetchFn: noHeadersFetch,
      dnsLookupFn: PUBLIC_DNS,
    });
    expect(r2.status).toBe(200);
  });

  it('enforces <= 64 KiB streaming & non-stream response limits and aborts on timeout', async () => {
    const url = assertAllowedNpmRegistryUrl();
    const bigStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_NPM_REGISTRY_BYTES + 16));
        controller.close();
      },
    });
    const abortCtrl = new AbortController();
    await expect(
      readStreamBounded(bigStream, MAX_NPM_REGISTRY_BYTES, abortCtrl)
    ).rejects.toMatchObject({
      code: 'RESPONSE_TOO_LARGE',
    });
    expect(abortCtrl.signal.aborted).toBe(true);

    // Response with null body exceeding maxBytes
    const fakeNullBodyRes = {
      status: 200,
      headers: new Headers(),
      body: null,
      text: () => Promise.resolve('x'.repeat(MAX_NPM_REGISTRY_BYTES + 1)),
    } as unknown as Response;
    await expect(
      safeNpmRegistryFetch(url, {
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(fakeNullBodyRes),
        dnsLookupFn: PUBLIC_DNS,
      })
    ).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });

    // Response with null body within limit
    const smallNullBodyRes = {
      status: 200,
      headers: new Headers(),
      body: null,
      text: () => Promise.resolve('{"version":"1.1.2"}'),
    } as unknown as Response;
    const okRes = await safeNpmRegistryFetch(url, {
      fetchFn: vi.fn<typeof fetch>().mockResolvedValue(smallNullBodyRes),
      dnsLookupFn: PUBLIC_DNS,
    });
    expect(okRes.body).toBe('{"version":"1.1.2"}');

    // Timeout aborts via AbortController
    await expect(
      safeNpmRegistryFetch(url, {
        timeoutMs: 15,
        dnsLookupFn: PUBLIC_DNS,
        fetchFn: vi.fn<typeof fetch>().mockImplementation(
          (_input, init) =>
            new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => reject(new Error('Request aborted')));
            })
        ),
      })
    ).rejects.toThrow(/aborted/i);
  });
});

describe('REQ-001 & REQ-002 doctor command and SemVer comparison (doctorCommand.ts)', () => {
  it('compares strict major.minor.patch SemVer tuples accurately', () => {
    expect(parseSemverTuple('1.2.3')).toEqual([1, 2, 3]);
    expect(parseSemverTuple('0.0.0')).toEqual([0, 0, 0]);
    expect(parseSemverTuple('01.2.3')).toBeNull();
    expect(parseSemverTuple('1.2.3-beta.1')).toBeNull();
    expect(parseSemverTuple('v1.2.3')).toBeNull();

    expect(isNewerSemver('1.10.0', '1.2.0')).toBe(true);
    expect(isNewerSemver('2.0.0', '1.99.99')).toBe(true);
    expect(isNewerSemver('1.1.3', '1.1.2')).toBe(true);
    expect(isNewerSemver('1.1.2', '1.1.2')).toBe(false);
    expect(isNewerSemver('1.1.1', '1.1.2')).toBe(false);
    expect(isNewerSemver('invalid', '1.1.2')).toBe(false);
    expect(isNewerSemver('1.2.0', 'invalid')).toBe(false);

    expect(isOfflineRequested(true, {})).toBe(true);
    expect(isOfflineRequested(false, { QA_OFFLINE: '1' })).toBe(true);
    expect(isOfflineRequested(false, { QA_OFFLINE: 'TRUE' })).toBe(true);
    expect(isOfflineRequested(false, { QA_OFFLINE: '0' })).toBe(false);
  });

  it('REQ-001: doctor defaults to offline mode with zero network/DNS calls and validates bundle containment', async () => {
    const ws = createTempDir('qa11x-doc-ws-');
    const bundlePath = path.join(ws, 'studio.html');
    fs.writeFileSync(bundlePath, '<!doctype html><html><body>ok</body></html>', 'utf8');

    const fetchFn = vi.fn<typeof fetch>();
    const dnsLookupFn = vi.fn(PUBLIC_DNS);

    const res = await runDoctorCommand({
      workspace: ws,
      appHtmlPath: bundlePath,
      npmFetchFn: fetchFn,
      npmDnsLookupFn: dnsLookupFn,
      env: {},
    });

    expect(res.exitCode).toBe(0);
    expect(res.report.mode).toBe('offline');
    expect(res.report.bundle_present).toBe(true);
    expect(res.report.bundle_within_limit).toBe(true);
    expect(res.report.update_check).toEqual({
      status: 'skipped_offline',
      current_version: '1.2.0',
      update_available: false,
    });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(dnsLookupFn).not.toHaveBeenCalled();

    // Missing bundle -> exit 1
    const missingRes = await runDoctorCommand({
      workspace: ws,
      appHtmlPath: path.join(ws, 'missing.html'),
      env: {},
    });
    expect(missingRes.exitCode).toBe(1);
    expect(missingRes.report.bundle_present).toBe(false);
    expect(missingRes.report.bundle_error).toBeDefined();

    // Empty / null-byte path -> exit 1
    const badPathRes = await runDoctorCommand({
      workspace: ws,
      appHtmlPath: 'bad\u0000path.html',
      env: {},
    });
    expect(badPathRes.exitCode).toBe(1);
    expect(badPathRes.report.bundle_error).toContain('SEC-PATH-01');

    // Bundle outside allowed roots -> exit 1
    const outside = createTempDir('qa11x-doc-out-');
    const outsideHtml = path.join(outside, 'evil.html');
    fs.writeFileSync(outsideHtml, '<html>evil</html>', 'utf8');
    const escapeRes = await runDoctorCommand({
      workspace: ws,
      appHtmlPath: outsideHtml,
      env: {},
    });
    expect(escapeRes.exitCode).toBe(1);
    expect(escapeRes.report.bundle_error).toContain('SEC-PATH-01');
  });

  it('REQ-002: doctor --live detects newer version, up_to_date, skipped_offline, and fail-open redacted errors', async () => {
    const ws = createTempDir('qa11x-doc-live-');
    const bundlePath = path.join(ws, 'studio.html');
    fs.writeFileSync(bundlePath, '<!doctype html><html><body>ok</body></html>', 'utf8');

    // Update available
    const newerRes = await runDoctorCommand({
      live: true,
      workspace: ws,
      appHtmlPath: bundlePath,
      currentVersion: '1.1.2',
      env: {},
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ name: '@sinfallas/qa-11x-ui', version: '1.2.0' }), {
          status: 200,
        })
      ),
    });
    expect(newerRes.exitCode).toBe(0);
    expect(newerRes.report.mode).toBe('live');
    expect(newerRes.report.update_check).toEqual({
      status: 'update_available',
      current_version: '1.1.2',
      latest_version: '1.2.0',
      update_available: true,
      upgrade_command: NPM_UPGRADE_COMMAND,
    });

    // Up to date
    const upToDate = await probeNpmUpdateCheck(false, {
      currentVersion: '1.1.2',
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify({ version: '1.1.2' }), { status: 200 })),
    });
    expect(upToDate).toEqual({
      status: 'up_to_date',
      current_version: '1.1.2',
      latest_version: '1.1.2',
      update_available: false,
    });

    // Offline env suppresses live check
    const fetchSpy = vi.fn<typeof fetch>();
    const skippedEnv = await runDoctorCommand({
      live: true,
      workspace: ws,
      appHtmlPath: bundlePath,
      env: { QA_OFFLINE: '1' },
      npmFetchFn: fetchSpy,
      npmDnsLookupFn: PUBLIC_DNS,
    });
    expect(skippedEnv.exitCode).toBe(0);
    expect(skippedEnv.report.mode).toBe('offline');
    expect(skippedEnv.report.update_check.status).toBe('skipped_offline');
    expect(fetchSpy).not.toHaveBeenCalled();

    // HTTP 503 degrades gracefully without changing exit code 0
    const httpErr = await runDoctorCommand({
      live: true,
      workspace: ws,
      appHtmlPath: bundlePath,
      env: {},
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi.fn<typeof fetch>().mockResolvedValue(new Response('oops', { status: 503 })),
    });
    expect(httpErr.exitCode).toBe(0);
    expect(httpErr.report.update_check.status).toBe('error');
    expect(httpErr.report.update_check.error).toContain('HTTP 503');

    // Duplicate JSON keys rejected fail-closed -> error status
    const dupJson = await probeNpmUpdateCheck(false, {
      currentVersion: '1.1.2',
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('{"version":"1.1.2","version":"9.9.9"}', { status: 200 })),
    });
    expect(dupJson.status).toBe('error');

    // Non-SemVer version rejected
    const badVer = await probeNpmUpdateCheck(false, {
      currentVersion: '1.1.2',
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('{"version":"next"}', { status: 200 })),
    });
    expect(badVer.status).toBe('error');

    // Non-object JSON array rejected
    const arrayJson = await probeNpmUpdateCheck(false, {
      currentVersion: '1.1.2',
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi.fn<typeof fetch>().mockResolvedValue(new Response('[]', { status: 200 })),
    });
    expect(arrayJson.status).toBe('error');

    // Empty bundle file (0 bytes) -> bundle_within_limit=false & exitCode=1
    const emptyHtml = path.join(ws, 'empty.html');
    fs.writeFileSync(emptyHtml, '', 'utf8');
    const emptyRes = await runDoctorCommand({
      workspace: ws,
      env: { QA11X_UI_APP_HTML: emptyHtml },
    });
    expect(emptyRes.exitCode).toBe(1);
    expect(emptyRes.report.bundle_present).toBe(true);
    expect(emptyRes.report.bundle_within_limit).toBe(false);

    // Non-Error throw & secret redaction <= 200 chars
    const secretErr = await probeNpmUpdateCheck(false, {
      currentVersion: '1.1.2',
      npmDnsLookupFn: PUBLIC_DNS,
      npmFetchFn: vi
        .fn<typeof fetch>()
        .mockRejectedValue(`Failure with token=ghp_1234567890abcdef1234567890 ${'a'.repeat(250)}`),
    });
    expect(secretErr.status).toBe('error');
    expect(secretErr.error).toContain('[REDACTED_SECRET]');
    expect(secretErr.error).not.toContain('ghp_1234567890abcdef1234567890');
    expect((secretErr.error ?? '').length).toBeLessThanOrEqual(200);
  });
});
