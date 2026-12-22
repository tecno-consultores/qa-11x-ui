// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_APP_DIR = path.resolve(__dirname, 'dist/app');

function collectInlineTagHashes(html: string, tagName: 'script' | 'style'): string[] {
  const openRe = new RegExp(`<${tagName}\\b[^>]*>`, 'gi');
  const closeToken = `</${tagName}>`;
  const hashes: string[] = [];
  let match: RegExpExecArray | null = openRe.exec(html);
  while (match !== null) {
    const startIdx = match.index + match[0].length;
    const endIdx = html.toLowerCase().indexOf(closeToken, startIdx);
    if (endIdx < 0) {
      break;
    }
    const body = html.slice(startIdx, endIdx);
    if (body.length > 0) {
      const digest = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
      hashes.push(`'sha256-${digest}'`);
    }
    openRe.lastIndex = endIdx + closeToken.length;
    match = openRe.exec(html);
  }
  return hashes;
}

function applyCspHashesToHtml(html: string): string {
  const scriptHashes = collectInlineTagHashes(html, 'script');
  const styleHashes = collectInlineTagHashes(html, 'style');
  const scriptDirective = scriptHashes.length > 0 ? scriptHashes.join(' ') : "'none'";
  const styleDirective = styleHashes.length > 0 ? styleHashes.join(' ') : "'none'";
  return html
    .replace("script-src 'self'", `script-src ${scriptDirective}`)
    .replace("style-src 'self'", `style-src ${styleDirective}`);
}

function cspSha256HashesPlugin(): Plugin {
  return {
    name: 'qa11x-csp-sha256-hashes',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      const htmlPath = path.join(DIST_APP_DIR, 'studio.html');
      if (!fs.existsSync(htmlPath)) {
        return;
      }
      const raw = fs.readFileSync(htmlPath, 'utf8');
      const updated = applyCspHashesToHtml(raw);
      if (updated !== raw) {
        fs.writeFileSync(htmlPath, updated, 'utf8');
      }
    },
  };
}

export default defineConfig({
  root: path.resolve(__dirname, 'src/app'),
  plugins: [vue(), viteSingleFile(), cspSha256HashesPlugin()],
  build: {
    outDir: DIST_APP_DIR,
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/app/studio.html'),
    },
  },
});
