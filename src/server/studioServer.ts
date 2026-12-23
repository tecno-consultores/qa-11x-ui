// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  STUDIO_RESOURCE_URI,
  STUDIO_TITLE,
  type StudioOpenPayload,
  type StudioTab,
  type WorkspaceListPayload,
} from '../shared/contracts.js';
import { loadAstGraph } from './readers/astGraphReader.js';
import { loadSessionForensics } from './readers/forensicsReader.js';
import { loadSarifSummary } from './readers/sarifReader.js';
import { loadWorkspaceState } from './readers/workspaceReader.js';
import {
  isPathContained,
  PathContainmentError,
  readContainedTextFile,
  redactSensitiveText,
  resolveAllowedRoots,
  resolveWorkspaceRoot,
} from './security.js';

export const STUDIO_SERVER_NAME = 'qa-11x-ui';
export const STUDIO_SERVER_VERSION = '1.2.0';

const APP_ONLY_META = {
  ui: {
    visibility: ['app' as const],
  },
};

const OPEN_STUDIO_META = {
  ui: {
    resourceUri: STUDIO_RESOURCE_URI,
  },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'aux_pane', title: STUDIO_TITLE },
      { type: 'global', title: STUDIO_TITLE },
    ],
  },
};

export const RESOURCE_META = {
  ui: {
    prefersBorder: false,
    csp: {
      connectDomains: [] as string[],
      resourceDomains: [] as string[],
      frameDomains: [] as string[],
    },
  },
};

const TAB_SCHEMA = z.enum(['gates', 'ast', 'forensics', 'sarif']);
const SARIF_SEV_SCHEMA = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);

export interface StudioServerOptions {
  readonly defaultWorkspace?: string;
  readonly allowedRoots?: readonly string[];
  readonly appHtmlPath?: string;
}

function defaultStudioHtmlPath(): string {
  const serverDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(serverDir, '..', 'app', 'studio.html');
}

function collectAllowedHtmlRoots(allowedRoots: readonly string[]): string[] {
  const candidates = [path.dirname(defaultStudioHtmlPath()), ...allowedRoots];
  const resolved: string[] = [];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
      const real = fs.realpathSync(dir);
      if (!resolved.includes(real)) {
        resolved.push(real);
      }
    }
  }
  return resolved;
}

function resolveAuthorizedHtmlTarget(
  htmlPath: string,
  allowedHtmlRoots: readonly string[]
): { readonly root: string; readonly absCandidate: string; readonly clean: string } {
  const clean = htmlPath.normalize('NFKC').trim();
  if (!clean || clean.includes('\0')) {
    throw new PathContainmentError('Studio HTML path is empty or invalid (SEC-PATH-01).');
  }
  const absCandidate = path.resolve(clean);
  const matchingRoot = allowedHtmlRoots.find((root) => isPathContained(root, absCandidate));
  if (!matchingRoot) {
    throw new PathContainmentError(
      `Studio HTML path rejected outside allowed roots (SEC-PATH-01): ${redactSensitiveText(clean)}`
    );
  }
  return { root: matchingRoot, absCandidate, clean };
}

function readStudioBundleHtml(htmlPath: string, allowedHtmlRoots: readonly string[]): string {
  const { root, absCandidate, clean } = resolveAuthorizedHtmlTarget(htmlPath, allowedHtmlRoots);
  const readRes = readContainedTextFile(root, absCandidate);
  if (!readRes.ok) {
    if (readRes.reason === 'missing') {
      throw new Error(
        `Studio single-file HTML bundle not found at ${redactSensitiveText(clean)}. Run 'make build' first.`
      );
    }
    throw new PathContainmentError(readRes.message);
  }
  return readRes.content;
}

function toJsonToolResult<T extends object>(summaryText: string, payload: T): CallToolResult {
  const structured = payload as unknown as Record<string, unknown>;
  return {
    content: [{ type: 'text', text: summaryText }],
    structuredContent: structured,
  };
}

function toErrorToolResult(err: unknown): CallToolResult {
  const raw = err instanceof Error ? err.message : 'Unexpected read-only studio error.';
  return {
    isError: true,
    content: [{ type: 'text', text: redactSensitiveText(raw) }],
  };
}

function formatOpenSummary(payload: StudioOpenPayload): string {
  const verdictLabel = payload.verdict ?? 'NO_ATTESTATION';
  const breakerLabel = payload.breakerBlocked ? 'BLOCKED' : 'CLEAR';
  return [
    `QA-11X Studio opened for '${payload.workspaceName}' (tab: ${payload.initialTab}, mode: read-only).`,
    `Posture: tier=${payload.tier} | verdict=${verdictLabel} | breaker=${breakerLabel} | ast=${payload.hasAstGraph ? 'ready' : 'missing'} | sarif_files=${payload.sarifFilesCount}.`,
  ].join('\n');
}

function buildOpenStudioPayload(workspaceRoot: string, initialTab: StudioTab): StudioOpenPayload {
  const ws = loadWorkspaceState(workspaceRoot);
  const ast = loadAstGraph(workspaceRoot, { maxNodes: 1 });
  const forensics = loadSessionForensics(workspaceRoot);
  const sarif = loadSarifSummary(workspaceRoot, { page: 1, pageSize: 1 });
  return {
    initialTab,
    workspaceName: ws.workspaceName,
    workspacePath: ws.workspacePath,
    tier: ws.config?.tier ?? 'standard',
    verdict: ws.attestation?.verdict ?? null,
    breakerBlocked: ws.breakerHealth.blocked,
    hasAstGraph: ast.totalNodes > 0,
    hasForensics: forensics.sourceFile !== null,
    sarifFilesCount: sarif.filesScanned.length,
  };
}

function buildWorkspaceListPayload(allowedRoots: readonly string[]): WorkspaceListPayload {
  const workspaces = allowedRoots.map((root, idx) => ({
    name: redactSensitiveText(path.basename(root) || 'workspace'),
    path: redactSensitiveText(root),
    isDefault: idx === 0,
  }));
  return {
    defaultWorkspacePath: workspaces[0]?.path ?? '',
    workspaces,
  };
}

function executeContained<T extends object>(
  requestedWorkspace: string | undefined,
  allowedRoots: readonly string[],
  action: (root: string) => { readonly text: string; readonly data: T }
): CallToolResult {
  try {
    const root = resolveWorkspaceRoot(requestedWorkspace, allowedRoots);
    const { text, data } = action(root);
    return toJsonToolResult(text, data);
  } catch (err: unknown) {
    return toErrorToolResult(err);
  }
}

function registerStudioResource(
  server: McpServer,
  htmlPath: string,
  allowedHtmlRoots: readonly string[]
): void {
  registerAppResource(
    server,
    STUDIO_TITLE,
    STUDIO_RESOURCE_URI,
    {
      description: 'QA-11X Studio read-only single-file interactive MCP App UI (SEP-1865).',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: RESOURCE_META,
    },
    () => {
      const html = readStudioBundleHtml(htmlPath, allowedHtmlRoots);
      return {
        contents: [
          {
            uri: STUDIO_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: RESOURCE_META,
          },
        ],
      };
    }
  );
}

function registerOpenStudioTool(server: McpServer, allowedRoots: readonly string[]): void {
  registerAppTool(
    server,
    'open_qa11x_studio',
    {
      title: STUDIO_TITLE,
      description:
        'Opens the read-only QA-11X Studio visual panel (Gates & Flight Recorder, AST Blast-Radius Explorer, Session Forensics, and SARIF Hygiene).',
      inputSchema: {
        workspace_path: z
          .string()
          .optional()
          .describe('Optional target workspace directory contained within QA11X_WORKSPACE_ROOTS.'),
        initial_tab: TAB_SCHEMA.optional().describe(
          'Optional initial panel tab: gates, ast, forensics, or sarif.'
        ),
      },
      _meta: OPEN_STUDIO_META,
    },
    (args) => {
      const tab: StudioTab = args.initial_tab ?? 'gates';
      return executeContained(args.workspace_path, allowedRoots, (root) => {
        const data = buildOpenStudioPayload(root, tab);
        return { text: formatOpenSummary(data), data };
      });
    }
  );
}

function registerAppListWorkspacesTool(server: McpServer, allowedRoots: readonly string[]): void {
  registerAppTool(
    server,
    'app_list_workspaces',
    {
      title: 'List Allowed Workspaces (App Only)',
      description: 'Read-only list of configured QA11X_WORKSPACE_ROOTS directories.',
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    () => {
      const data = buildWorkspaceListPayload(allowedRoots);
      return toJsonToolResult(`Configured read-only workspaces: ${data.workspaces.length}.`, data);
    }
  );
}

function registerAppWorkspaceTool(server: McpServer, allowedRoots: readonly string[]): void {
  registerAppTool(
    server,
    'app_load_workspace_state',
    {
      title: 'Load Workspace State (App Only)',
      description:
        'Read-only loader for QA-11X config, flight recorder, certify state, verdict, and CI gate.',
      inputSchema: {
        workspace_path: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    (args) =>
      executeContained(args.workspace_path, allowedRoots, (root) => {
        const data = loadWorkspaceState(root);
        return {
          text: `Workspace '${data.workspaceName}' loaded (${data.mode}, stages=${data.certifyStages.length}).`,
          data,
        };
      })
  );
}

function registerAppAstTool(server: McpServer, allowedRoots: readonly string[]): void {
  registerAppTool(
    server,
    'app_load_ast_graph',
    {
      title: 'Load AST Graph (App Only)',
      description:
        'Read-only loader for graphify-out/graph.json with paginated clusters, N-hop impact, cycles, and boundaries.',
      inputSchema: {
        workspace_path: z.string().optional(),
        query: z.string().optional(),
        selected_node_id: z.string().optional(),
        max_nodes: z.number().int().min(1).max(250).optional(),
        page: z.number().int().min(1).optional(),
        page_size: z.number().int().min(1).max(250).optional(),
        hop_depth: z.number().int().min(1).max(4).optional(),
      },
      _meta: APP_ONLY_META,
    },
    (args) =>
      executeContained(args.workspace_path, allowedRoots, (root) => {
        const data = loadAstGraph(root, {
          query: args.query,
          selectedNodeId: args.selected_node_id,
          maxNodes: args.max_nodes,
          page: args.page,
          pageSize: args.page_size,
          hopDepth: args.hop_depth,
        });
        return {
          text: `AST graph '${data.workspaceName}': ${data.nodes.length}/${data.totalNodes} nodes (page ${data.page}/${data.totalPages}).`,
          data,
        };
      })
  );
}

function registerAppForensicsTool(server: McpServer, allowedRoots: readonly string[]): void {
  registerAppTool(
    server,
    'app_load_session_forensics',
    {
      title: 'Load Session Forensics (App Only)',
      description: 'Read-only loader for diagnose-session JSON reports with SEC-06 redaction.',
      inputSchema: {
        workspace_path: z.string().optional(),
        report_path: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    (args) =>
      executeContained(args.workspace_path, allowedRoots, (root) => {
        const data = loadSessionForensics(root, args.report_path);
        return {
          text: `Forensics '${data.workspaceName}': ${data.totalFindings} findings (${data.mode}).`,
          data,
        };
      })
  );
}

function registerAppSarifTool(server: McpServer, allowedRoots: readonly string[]): void {
  registerAppTool(
    server,
    'app_load_sarif_summary',
    {
      title: 'Load SARIF Summary (App Only)',
      description: 'Read-only SARIF 2.1.0 aggregator with pagination and qa-11x-ignore inventory.',
      inputSchema: {
        workspace_path: z.string().optional(),
        severity: SARIF_SEV_SCHEMA.optional(),
        query: z.string().optional(),
        page: z.number().int().min(1).optional(),
        page_size: z.number().int().min(1).max(100).optional(),
      },
      _meta: APP_ONLY_META,
    },
    (args) =>
      executeContained(args.workspace_path, allowedRoots, (root) => {
        const data = loadSarifSummary(root, {
          severity: args.severity,
          query: args.query,
          page: args.page,
          pageSize: args.page_size,
        });
        return {
          text: `SARIF '${data.workspaceName}': ${data.totalFindings} findings across ${data.filesScanned.length} file(s).`,
          data,
        };
      })
  );
}

function resolveServerAllowedRoots(options: StudioServerOptions): string[] {
  if (options.allowedRoots && options.allowedRoots.length > 0) {
    return [...options.allowedRoots];
  }
  return resolveAllowedRoots(options.defaultWorkspace);
}

export function createStudioServer(options: StudioServerOptions = {}): McpServer {
  const allowedRoots = resolveServerAllowedRoots(options);
  const allowedHtmlRoots = collectAllowedHtmlRoots(allowedRoots);
  const htmlPath = options.appHtmlPath ?? process.env.QA11X_UI_APP_HTML ?? defaultStudioHtmlPath();
  const server = new McpServer({
    name: STUDIO_SERVER_NAME,
    version: STUDIO_SERVER_VERSION,
  });
  registerStudioResource(server, htmlPath, allowedHtmlRoots);
  registerOpenStudioTool(server, allowedRoots);
  registerAppListWorkspacesTool(server, allowedRoots);
  registerAppWorkspaceTool(server, allowedRoots);
  registerAppAstTool(server, allowedRoots);
  registerAppForensicsTool(server, allowedRoots);
  registerAppSarifTool(server, allowedRoots);
  return server;
}
