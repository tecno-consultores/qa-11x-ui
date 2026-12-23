// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CliUsageError,
  parseCliArgs,
  renderCliHelpText,
  renderDoctorHelpText,
  renderUpgradeHelpText,
  runCli,
} from '../../src/server/cli/cliRouter.js';
import {
  runUpgradeCommand,
  UPGRADE_COMMAND_HINT,
  UPGRADE_PLUGIN_NOTICE,
  UPGRADE_RELOAD_NOTICE,
} from '../../src/server/cli/upgradeCommand.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function seedNpxHash(
  homeDir: string,
  hashName: string,
  pkgJson: Record<string, unknown> | null,
  options: { readonly includePkg?: boolean; readonly includeBin?: boolean } = {}
): { readonly hashDir: string; readonly pkgDir: string; readonly binPath: string } {
  const hashDir = path.join(homeDir, '.npm', '_npx', hashName);
  const pkgDir = path.join(hashDir, 'node_modules', '@sinfallas', 'qa-11x-ui');
  const binDir = path.join(hashDir, 'node_modules', '.bin');
  const binPath = path.join(binDir, 'qa-11x-ui');
  fs.mkdirSync(hashDir, { recursive: true });
  if (pkgJson !== null) {
    fs.writeFileSync(path.join(hashDir, 'package.json'), JSON.stringify(pkgJson), 'utf8');
  }
  if (options.includePkg !== false) {
    fs.mkdirSync(path.join(pkgDir, 'dist', 'server'), { recursive: true });
    fs.writeFileSync(path.join(pkgDir, 'dist', 'server', 'index.js'), '// stub\n', 'utf8');
  }
  if (options.includeBin === true) {
    fs.mkdirSync(binDir, { recursive: true });
    fs.symlinkSync('../@sinfallas/qa-11x-ui/dist/server/index.js', binPath);
  }
  return { hashDir, pkgDir, binPath };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('REQ-003 safe _npx cache purge upgrade CLI (upgradeCommand.ts)', () => {
  it('succeeds cleanly with zero targets when ~/.npm/_npx does not exist', () => {
    const homeDir = createTempDir('qa11x-upg-empty-');
    const res = runUpgradeCommand({ homeDir, json: true });
    expect(res.exitCode).toBe(0);
    expect(res.report?.targeted_paths).toEqual([]);
    expect(res.report?.removed_paths).toEqual([]);
    expect(res.report?.upgrade_command).toBe(UPGRADE_COMMAND_HINT);
    expect(res.report?.reload_notice).toBe(UPGRADE_RELOAD_NOTICE);
    expect(res.report?.plugin_notice).toBe(UPGRADE_PLUGIN_NOTICE);

    // Also when .npm exists without _npx
    fs.mkdirSync(path.join(homeDir, '.npm'), { recursive: true });
    const res2 = runUpgradeCommand({ homeDir });
    expect(res2.exitCode).toBe(0);
    expect(res2.output).toContain('APPLIED');
    expect(res2.output).toContain(UPGRADE_RELOAD_NOTICE);
    expect(res2.output).toContain(UPGRADE_PLUGIN_NOTICE);
  });

  it('previews exclusive and shared _npx hashes on --dry-run and purges safely on live run', () => {
    const homeDir = createTempDir('qa11x-upg-mix-');
    const exclusive = seedNpxHash(homeDir, 'hash-exclusive', {
      dependencies: { '@sinfallas/qa-11x-ui': '^1.1.2' },
    });
    const shared = seedNpxHash(
      homeDir,
      'hash-shared',
      {
        dependencies: { '@sinfallas/qa-11x-ui': '^1.1.2', other: '1.0.0' },
      },
      { includeBin: true }
    );
    const withDevDeps = seedNpxHash(homeDir, 'hash-devdeps', {
      dependencies: { '@sinfallas/qa-11x-ui': '^1.1.2' },
      devDependencies: { vitest: '1.0.0' },
    });
    const noPkgJson = seedNpxHash(homeDir, 'hash-nopkg', null);
    const badPkgJson = seedNpxHash(homeDir, 'hash-badjson', null);
    fs.writeFileSync(path.join(badPkgJson.hashDir, 'package.json'), '{bad', 'utf8');

    // Unrelated hash & plain file inside _npx should be skipped safely
    const unrelatedDir = path.join(homeDir, '.npm', '_npx', 'hash-unrelated');
    fs.mkdirSync(path.join(unrelatedDir, 'node_modules', 'chalk'), { recursive: true });
    const scopeOnlyDir = path.join(homeDir, '.npm', '_npx', 'hash-scope-only');
    fs.mkdirSync(path.join(scopeOnlyDir, 'node_modules', '@sinfallas', 'other-pkg'), {
      recursive: true,
    });
    const noNmDir = path.join(homeDir, '.npm', '_npx', 'hash-no-nm');
    fs.mkdirSync(noNmDir, { recursive: true });
    const nullDeps = seedNpxHash(homeDir, 'hash-null-deps', { dependencies: null });
    fs.mkdirSync(path.join(nullDeps.hashDir, 'node_modules', '.bin'), { recursive: true });
    const regularBin = seedNpxHash(homeDir, 'hash-regular-bin', {
      dependencies: { '@sinfallas/qa-11x-ui': '^1.1.2' },
      optionalDependencies: { fsevents: '2.0.0' },
    });
    fs.mkdirSync(path.join(regularBin.hashDir, 'node_modules', '.bin'), { recursive: true });
    fs.writeFileSync(
      path.join(regularBin.hashDir, 'node_modules', '.bin', 'qa-11x-ui'),
      '#!/bin/sh\n',
      'utf8'
    );
    fs.writeFileSync(path.join(homeDir, '.npm', '_npx', 'README.txt'), 'ignore', 'utf8');

    // Dry run deletes nothing
    const dryRes = runUpgradeCommand({ homeDir, dryRun: true });
    expect(dryRes.exitCode).toBe(0);
    expect(dryRes.output).toContain('DRY-RUN');
    expect(dryRes.output).toContain('target:');
    expect(dryRes.report?.removed_paths).toEqual([]);
    expect(dryRes.report?.targeted_paths).toContain(fs.realpathSync(exclusive.hashDir));
    expect(dryRes.report?.targeted_paths).toContain(fs.realpathSync(shared.pkgDir));
    expect(dryRes.report?.targeted_paths).toContain(
      path.join(fs.realpathSync(shared.hashDir), 'node_modules', '.bin', 'qa-11x-ui')
    );
    expect(dryRes.report?.targeted_paths).toContain(fs.realpathSync(withDevDeps.pkgDir));
    expect(dryRes.report?.targeted_paths).toContain(fs.realpathSync(noPkgJson.pkgDir));
    expect(dryRes.report?.targeted_paths).toContain(fs.realpathSync(badPkgJson.pkgDir));
    expect(fs.existsSync(exclusive.hashDir)).toBe(true);

    // Live run removes targeted paths while keeping shared hash parent & unrelated hash
    const liveRes = runUpgradeCommand({ homeDir, json: true });
    expect(liveRes.exitCode).toBe(0);
    expect(liveRes.report?.removed_paths.length).toBe(liveRes.report?.targeted_paths.length);
    expect(fs.existsSync(exclusive.hashDir)).toBe(false);
    expect(fs.existsSync(shared.pkgDir)).toBe(false);
    expect(fs.existsSync(shared.binPath)).toBe(false);
    expect(fs.existsSync(shared.hashDir)).toBe(true);
    expect(fs.existsSync(withDevDeps.hashDir)).toBe(true);
    expect(fs.existsSync(withDevDeps.pkgDir)).toBe(false);
    expect(fs.existsSync(unrelatedDir)).toBe(true);
  });

  it('fails closed on symlinks escaping _npx and invalid homeDir without deleting external targets', () => {
    const outsideDir = createTempDir('qa11x-upg-outside-');
    const sentinel = path.join(outsideDir, 'keep.txt');
    fs.writeFileSync(sentinel, 'do-not-delete', 'utf8');

    // Symlinked _npx root
    const homeSymRoot = createTempDir('qa11x-upg-symroot-');
    fs.mkdirSync(path.join(homeSymRoot, '.npm'), { recursive: true });
    fs.symlinkSync(outsideDir, path.join(homeSymRoot, '.npm', '_npx'));
    const r1 = runUpgradeCommand({ homeDir: homeSymRoot });
    expect(r1.exitCode).toBe(1);
    expect(r1.isError).toBe(true);
    expect(r1.output).toContain('SEC-PATH-01');
    expect(fs.existsSync(sentinel)).toBe(true);

    // Symlink hash entry inside _npx pointing outside
    const homeSymHash = createTempDir('qa11x-upg-symhash-');
    fs.mkdirSync(path.join(homeSymHash, '.npm', '_npx'), { recursive: true });
    fs.symlinkSync(outsideDir, path.join(homeSymHash, '.npm', '_npx', 'evil-hash'));
    const r2 = runUpgradeCommand({ homeDir: homeSymHash });
    expect(r2.exitCode).toBe(1);
    expect(r2.output).toContain('SEC-PATH-01');
    expect(fs.existsSync(sentinel)).toBe(true);

    // Symlinked .bin/qa-11x-ui pointing outside _npx
    const homeSymBin = createTempDir('qa11x-upg-symbin-');
    const seeded = seedNpxHash(homeSymBin, 'hash-escape-bin', {
      dependencies: { '@sinfallas/qa-11x-ui': '^1.1.2', other: '1.0.0' },
    });
    const binDir = path.join(seeded.hashDir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    fs.symlinkSync(sentinel, path.join(binDir, 'qa-11x-ui'));
    const r3 = runUpgradeCommand({ homeDir: homeSymBin });
    expect(r3.exitCode).toBe(1);
    expect(r3.output).toContain('SEC-PATH-01');
    expect(fs.existsSync(sentinel)).toBe(true);

    // Invalid homeDir with null byte
    const r4 = runUpgradeCommand({ homeDir: 'bad\u0000home' });
    expect(r4.exitCode).toBe(1);
    expect(r4.output).toContain('SEC-PATH-01');

    // Non-existent homeDir resolves cleanly with zero targets
    const r5 = runUpgradeCommand({ homeDir: path.join(outsideDir, 'does-not-exist') });
    expect(r5.exitCode).toBe(0);
    expect(r5.report?.targeted_paths).toEqual([]);
  });
});

describe('REQ-004 CLI router, subcommands, TTY anti-hang & exit codes (cliRouter.ts)', () => {
  it('parses serve, doctor, upgrade args and rejects invalid subcommands/options', () => {
    expect(
      parseCliArgs(['--workspace', '/tmp', '--roots', '/tmp', '--app-html', 'a.html', '--stdio'])
    ).toMatchObject({
      subcommand: 'serve',
      workspace: '/tmp',
      rootsEnv: '/tmp',
      appHtmlPath: 'a.html',
      forceStdio: true,
    });
    expect(parseCliArgs(['serve', '--version'])).toMatchObject({
      subcommand: 'serve',
      version: true,
    });
    expect(parseCliArgs(['doctor', '--live', '--offline', '--json'])).toMatchObject({
      subcommand: 'doctor',
      live: true,
      offline: true,
      json: true,
    });
    expect(parseCliArgs(['upgrade', '--dry-run', '--json'])).toMatchObject({
      subcommand: 'upgrade',
      dryRun: true,
      json: true,
    });

    expect(() => parseCliArgs(['unknown-cmd'])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['doctor', '--dry-run'])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['upgrade', '--live'])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['--workspace'])).toThrow(CliUsageError);
    expect(() => parseCliArgs(['doctor', '--roots', '--live'])).toThrow(CliUsageError);
  });

  it('dispatches help, version, TTY anti-hang, serve, doctor, upgrade & error exit codes cleanly', async () => {
    const out: string[] = [];
    const err: string[] = [];
    const capture = {
      stdout: (s: string) => out.push(s),
      stderr: (s: string) => err.push(s),
    };

    expect(await runCli(['--version'], capture)).toBe(0);
    expect(out.pop()).toContain('qa-11x-ui 1.2.0');

    expect(await runCli(['-h'], capture)).toBe(0);
    expect(out.pop()).toContain(renderCliHelpText());

    expect(await runCli(['doctor', '--help'], capture)).toBe(0);
    expect(out.pop()).toContain(renderDoctorHelpText());

    expect(await runCli(['upgrade', '--help'], capture)).toBe(0);
    expect(out.pop()).toContain(renderUpgradeHelpText());

    // TTY anti-hang (QA-CLI-TTY-01)
    const startStub = vi.fn(() => Promise.resolve(undefined));
    expect(await runCli([], { ...capture, isTTY: true, startStdioServer: startStub })).toBe(0);
    expect(startStub).not.toHaveBeenCalled();

    // Non-TTY / --stdio boots offline MCP server
    const ws = createTempDir('qa11x-cli-ws-');
    const html = path.join(ws, 'studio.html');
    fs.writeFileSync(html, '<!doctype html><html><body>ok</body></html>', 'utf8');
    expect(
      await runCli(['--workspace', ws, '--app-html', html, '--stdio'], {
        ...capture,
        isTTY: true,
        startStdioServer: startStub,
      })
    ).toBe(0);
    expect(startStub).toHaveBeenCalledOnce();

    // doctor via CLI router
    expect(
      await runCli(['doctor', '--workspace', ws, '--app-html', html, '--json'], {
        ...capture,
        env: {},
      })
    ).toBe(0);
    const docJson = JSON.parse(out.pop() ?? '{}') as {
      mode: string;
      update_check: { status: string };
    };
    expect(docJson.mode).toBe('offline');
    expect(docJson.update_check.status).toBe('skipped_offline');

    // upgrade via CLI router (success & fail-closed stderr)
    const homeDir = createTempDir('qa11x-cli-home-');
    expect(await runCli(['upgrade', '--dry-run', '--json'], { ...capture, homeDir })).toBe(0);
    expect(JSON.parse(out.pop() ?? '{}')).toMatchObject({ dry_run: true, removed_paths: [] });

    expect(await runCli(['upgrade'], { ...capture, homeDir: 'bad\u0000home' })).toBe(1);
    expect(err.pop()).toContain('SEC-PATH-01');

    // Usage error -> exit 2
    expect(await runCli(['bogus-subcommand'], capture)).toBe(2);
    expect(err.pop()).toContain('Unknown subcommand');

    // Runtime exception -> exit 1 (Error and non-Error rejection)
    expect(
      await runCli(['--workspace', ws, '--stdio'], {
        ...capture,
        startStdioServer: () => Promise.reject(new Error('boom')),
      })
    ).toBe(1);
    expect(err.pop()).toContain('boom');

    expect(
      await runCli(['--workspace', ws, '--stdio'], {
        ...capture,
        startStdioServer: vi.fn<() => Promise<void>>().mockRejectedValue('string-boom'),
      })
    ).toBe(1);
    expect(err.pop()).toContain('string-boom');
  });
});
