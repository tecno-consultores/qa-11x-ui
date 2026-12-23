#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parseCliArgs, renderCliHelpText, runCli, type ParsedCliArgs } from './cli/cliRouter.js';
import { createStudioServer, STUDIO_SERVER_NAME } from './studioServer.js';

export { parseCliArgs, renderCliHelpText, type ParsedCliArgs };

async function main(): Promise<void> {
  const exitCode = await runCli(process.argv.slice(2), {
    isTTY: Boolean(process.stdin.isTTY),
    startStdioServer: async ({ allowedRoots, appHtmlPath }) => {
      const server = createStudioServer({ allowedRoots, appHtmlPath });
      const transport = new StdioServerTransport();
      await server.connect(transport);
    },
  });
  if (exitCode !== 0) {
    process.exitCode = exitCode;
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`[${STUDIO_SERVER_NAME}] Fatal startup error: ${message}\n`);
  process.exit(1);
});
