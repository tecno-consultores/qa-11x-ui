// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import StudioApp from '../../src/app/StudioApp.vue';
import AstExplorerPanel from '../../src/app/components/AstExplorerPanel.vue';
import ForensicsPanel from '../../src/app/components/ForensicsPanel.vue';
import GatesPanel from '../../src/app/components/GatesPanel.vue';
import SarifPanel from '../../src/app/components/SarifPanel.vue';
import {
  createDefaultStandaloneSnapshot,
  type StandaloneStudioSnapshot,
} from '../../src/app/bridge/standaloneSnapshot.js';
import {
  connectStudioClient,
  createStandaloneStudioClient,
  type StudioClient,
} from '../../src/app/bridge/studioBridge.js';
import { normalizeStudioLocale, resolveStudioLocale } from '../../src/app/i18n/messages.js';
import {
  clampAstZoom,
  computeAstSvgLayout,
  edgePairKey,
  truncateSvgText,
} from '../../src/app/utils/astLayout.js';

function createVirginSnapshot(): StandaloneStudioSnapshot {
  return {
    workspace: {
      workspaceName: 'virgin-repo',
      workspacePath: '/workspace/virgin-repo',
      mode: 'virgin',
      loadedAt: '2026-12-14T12:00:00Z',
      warnings: [],
      config: null,
      checkpoint: null,
      activeTaskPreview: null,
      breakerHealth: {
        hasData: false,
        blocked: false,
        maxStreak: 0,
        totalOscillations: 0,
        activeFindingsCount: 0,
        sessionKey: null,
      },
      certifyStages: [],
      attestation: null,
      ciGateResult: null,
    },
    ast: {
      workspaceName: 'virgin-repo',
      mode: 'virgin',
      warnings: [],
      totalNodes: 0,
      totalEdges: 0,
      truncated: false,
      maxNodes: 150,
      page: 1,
      pageSize: 150,
      totalPages: 1,
      hopDepth: 1,
      query: '',
      nodes: [],
      edges: [],
      selectedNodeId: null,
      incomingCallers: [],
      outgoingCallees: [],
      incomingImpactIds: [],
      outgoingImpactIds: [],
      cycleNodeIds: [],
      cycleEdges: [],
      boundaryViolations: [],
      hasBoundariesConfig: false,
    },
    forensics: {
      workspaceName: 'virgin-repo',
      mode: 'virgin',
      warnings: [],
      sourceFile: null,
      schemaVersion: null,
      redactLevel: null,
      transcriptPath: null,
      skillTimeline: [],
      tokenAndTurnStats: { total_events: 0, tool_calls: 0, approx_tokens: 0, top_tools: [] },
      dimensionsSummary: {
        skill_timeline: 0,
        rule_zero_violations: 0,
        repeated_work: 0,
        token_and_turn_stats: 0,
        plan_and_evidence_gaps: 0,
      },
      findings: [],
      totalFindings: 0,
      truncated: false,
    },
    sarif: {
      workspaceName: 'virgin-repo',
      mode: 'virgin',
      warnings: [],
      filesScanned: [],
      severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 },
      suppressionsCount: 0,
      qaIgnoreCount: 0,
      qaIgnoreScanTruncated: false,
      page: 1,
      pageSize: 50,
      totalFindings: 0,
      totalPages: 1,
      findings: [],
    },
  };
}

describe('AST layout math, i18n & studioBridge — REQ-004, REQ-007', () => {
  it('REQ-004: normalizes EN/ES locales and computes SVG layout with cycle & boundary violation roles', () => {
    expect(normalizeStudioLocale('en-US')).toBe('en');
    expect(normalizeStudioLocale('es_VE')).toBe('es');
    expect(normalizeStudioLocale('fr-FR')).toBeNull();
    expect(normalizeStudioLocale(null)).toBeNull();
    expect(resolveStudioLocale('en', 'es', 'es')).toBe('en');
    expect(resolveStudioLocale(null, null, 'en')).toBe('en');
    expect(resolveStudioLocale(null, null, 'auto')).toBe('es');

    expect(clampAstZoom(0.1)).toBeCloseTo(0.35, 5);
    expect(clampAstZoom(5)).toBeCloseTo(2.5, 5);
    expect(clampAstZoom(Number.NaN)).toBe(1);
    expect(truncateSvgText('short', 10)).toBe('short');
    expect(truncateSvgText('veryLongFunctionIdentifierName', 10)).toBe('veryLongF…');

    const snap = createDefaultStandaloneSnapshot();
    const sameColEdges = [
      ...snap.ast.edges,
      { source: 'fn:index:main', target: 'fn:studioServer:createStudioServer', relation: 'calls' },
      {
        source: 'fn:security:resolveWorkspaceRoot',
        target: 'fn:studioServer:createStudioServer',
        relation: 'callback',
      },
      {
        source: 'fn:security:resolveWorkspaceRoot',
        target: 'fn:security:isPathContained',
        relation: 'calls',
      },
      { source: 'missing-a', target: 'missing-b', relation: 'calls' },
    ];
    const layout = computeAstSvgLayout(snap.ast.nodes, sameColEdges, snap.ast.selectedNodeId, {
      incomingIds: new Set(['fn:index:main']),
      outgoingIds: new Set(['fn:security:resolveWorkspaceRoot', 'fn:security:isPathContained']),
      cycleEdgeKeys: new Set([
        edgePairKey('fn:security:resolveWorkspaceRoot', 'fn:studioServer:createStudioServer'),
      ]),
      violationEdgeKeys: new Set([
        edgePairKey('fn:studioServer:createStudioServer', 'fn:workspaceReader:loadWorkspaceState'),
      ]),
    });
    expect(layout.nodes).toHaveLength(snap.ast.nodes.length);
    expect(layout.edges.some((e) => e.role === 'incoming')).toBe(true);
    expect(layout.edges.some((e) => e.role === 'outgoing')).toBe(true);
    expect(layout.edges.some((e) => e.role === 'cycle')).toBe(true);
    expect(layout.edges.some((e) => e.role === 'violation')).toBe(true);

    const unselectedLayout = computeAstSvgLayout(snap.ast.nodes, snap.ast.edges, null);
    expect(unselectedLayout.edges.every((e) => e.role === 'default')).toBe(true);
    const emptyLayout = computeAstSvgLayout([], [], null);
    expect(emptyLayout.nodes).toEqual([]);
  });

  it('connects in standalone mode outside an iframe and supports search/filter/focus', async () => {
    const client = await connectStudioClient({
      onHostTheme: vi.fn(),
      onOpenContext: vi.fn(),
    });
    expect(client.runtimeMode).toBe('standalone');
    expect(client.canSendFocusToChat()).toBe(true);

    const astFiltered = await client.loadAstGraph({ query: 'resolveWorkspaceRoot' });
    expect(astFiltered.nodes).toHaveLength(1);

    const sarifFiltered = await client.loadSarifSummary({
      severity: 'HIGH',
      query: 'security',
      page: 1,
    });
    expect(sarifFiltered.totalFindings).toBe(1);

    const focusMsg = await client.sendFocusToChat('ctx', 'createStudioServer');
    expect(focusMsg).toContain('createStudioServer');
  });
});

describe('StudioApp Vue 3 Components — REQ-003, REQ-004, REQ-007 Trimodal & Interactive Flows', () => {
  it('mounts cleanly without injected client prop using standalone connector', async () => {
    const wrapper = mount(StudioApp);
    await flushPromises();
    expect(wrapper.text()).toContain('QA-11X Studio');
    expect(wrapper.text()).toContain('APTO PARA MERGE');
  });

  it('renders Virgin empty states across all 4 tabs with exact qa-11x commands', async () => {
    const client = createStandaloneStudioClient(createVirginSnapshot());
    const wrapper = mount(StudioApp, { props: { client } });
    await flushPromises();

    expect(wrapper.text()).toContain('VIRGEN');
    expect(wrapper.text()).toContain('make certify && make pr-verdict');

    await wrapper.find('#tab-ast').trigger('click');
    expect(wrapper.text()).toContain('./scripts/actualizar-grafos-graphify.sh');

    await wrapper.find('#tab-forensics').trigger('click');
    expect(wrapper.text()).toContain('diagnose-session --json');

    await wrapper.find('#tab-sarif').trigger('click');
    expect(wrapper.text()).toContain('make audit');
  });

  it('REQ-004: supports Nominal interactions, EN/ES toggle, AST pagination & hop depth, zoom, Forensics & SARIF filters', async () => {
    const snap = createDefaultStandaloneSnapshot();
    const baseClient = createStandaloneStudioClient({
      ...snap,
      ast: { ...snap.ast, pageSize: 3, totalPages: 2, truncated: true },
      sarif: { ...snap.sarif, pageSize: 2, totalPages: 2 },
    });
    const loadWorkspaceSpy = vi.spyOn(baseClient, 'loadWorkspaceState');
    const sendFocusSpy = vi.spyOn(baseClient, 'sendFocusToChat');

    const wrapper = mount(StudioApp, { props: { client: baseClient } });
    await flushPromises();

    // Locale toggle ES <-> EN
    expect(document.documentElement.lang).toBe('es');
    await wrapper.find('[data-testid="locale-toggle"]').trigger('click');
    expect(document.documentElement.lang).toBe('en');
    expect(wrapper.text()).toContain('Read-Only');
    await wrapper.find('[data-testid="locale-toggle"]').trigger('click');
    expect(document.documentElement.lang).toBe('es');

    // Theme toggle Dark <-> Light
    const themeBtn = wrapper.find('[data-testid="theme-toggle"]');
    expect(document.documentElement.dataset.theme).toBe('dark');
    await themeBtn.trigger('click');
    expect(document.documentElement.dataset.theme).toBe('light');
    await themeBtn.trigger('click');
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Explicit Refresh button
    const priorCalls = loadWorkspaceSpy.mock.calls.length;
    await wrapper.find('[data-testid="refresh-btn"]').trigger('click');
    await flushPromises();
    expect(loadWorkspaceSpy.mock.calls.length).toBeGreaterThan(priorCalls);

    // Keyboard navigation across tabs
    await wrapper.find('#tab-gates').trigger('keydown', { key: 'Escape' });
    await wrapper.find('#tab-gates').trigger('keydown', { key: 'ArrowRight' });
    expect(wrapper.find('#panel-ast').exists()).toBe(true);

    // AST hop selector & pagination
    await wrapper.find('#ast-hop-select').setValue('2');
    await flushPromises();
    await wrapper.find('#ast-page-next').trigger('click');
    await flushPromises();
    await wrapper.find('#ast-page-prev').trigger('click');
    await flushPromises();

    // AST zoom controls, keyboard shortcuts, node selection via click/Enter/Space
    await wrapper.find('#ast-zoom-in').trigger('click');
    expect(wrapper.find('#ast-zoom-readout').text()).toBe('118%');
    await wrapper.find('#ast-zoom-out').trigger('click');
    await wrapper.find('#ast-zoom-reset').trigger('click');
    expect(wrapper.find('#ast-zoom-readout').text()).toBe('100%');

    const canvasRegion = wrapper.find('.ast-canvas-wrap');
    await canvasRegion.trigger('keydown', { key: '+' });
    await canvasRegion.trigger('keydown', { key: '-' });
    await canvasRegion.trigger('keydown', { key: '0' });
    await canvasRegion.trigger('keydown', { key: 'x' });
    await wrapper.find('#ast-search').trigger('keydown', { key: '+' });

    const svgNodes = wrapper.findAll('g.ast-node-g');
    await svgNodes[2]?.trigger('click');
    await flushPromises();
    await svgNodes[0]?.trigger('keydown.enter');
    await flushPromises();
    await svgNodes[1]?.trigger('keydown.space');
    await flushPromises();

    await svgNodes[0]?.trigger('click');
    await flushPromises();
    const listBtns = wrapper.findAll('#ast-detail-panel button.list-item-btn');
    expect(listBtns.length).toBeGreaterThanOrEqual(2);
    await listBtns[0]?.trigger('click');
    await flushPromises();
    await svgNodes[0]?.trigger('click');
    await flushPromises();
    const outgoingBtns = wrapper.findAll('#ast-detail-panel button.list-item-btn');
    await outgoingBtns[outgoingBtns.length - 1]?.trigger('click');
    await flushPromises();

    await wrapper.find('[data-testid="send-focus-btn"]').trigger('click');
    await flushPromises();
    expect(sendFocusSpy).toHaveBeenCalledTimes(1);

    await wrapper.find('#ast-search').setValue('resolveWorkspaceRoot');
    await flushPromises();
    expect(wrapper.find('#ast-detail-panel').text()).toContain('resolveWorkspaceRoot');
    await wrapper.find('#ast-search').setValue('no-symbol-matches-xyz');
    await flushPromises();
    expect(wrapper.text()).toContain('Ningún símbolo coincide con el filtro actual');

    // Forensics tab + filters
    await wrapper.find('#tab-forensics').trigger('click');
    expect(wrapper.text()).toContain('qa-11x-architect');
    await wrapper.find('#forensics-dimension-filter').setValue('repeated_work');
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
    await wrapper.find('#forensics-severity-filter').setValue('HIGH');
    expect(wrapper.text()).toContain('No existen hallazgos');

    // SARIF tab + pagination + filters
    await wrapper.find('#tab-sarif').trigger('click');
    expect(wrapper.text()).toContain('Página 1 de 2');
    const pageButtons = wrapper.findAll('.pagination-bar button');
    await pageButtons[1]?.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Página 2 de 2');
    await pageButtons[0]?.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Página 1 de 2');

    await wrapper.find('#sarif-severity-filter').setValue('HIGH');
    await flushPromises();
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
    await wrapper.find('#sarif-search-input').setValue('no-match-xyz');
    await flushPromises();
    expect(wrapper.text()).toContain('No hay hallazgos SARIF');
  });

  it('REQ-003 & REQ-004: displays Degraded warnings, tampered attestation, CI gate card, AST cycles/boundaries, and SARIF truncation', async () => {
    const snap = createDefaultStandaloneSnapshot();
    const degradedClient: StudioClient = createStandaloneStudioClient({
      ...snap,
      workspace: {
        ...snap.workspace,
        mode: 'degraded',
        warnings: ['.qa-11x.json: Invalid JSON object.'],
        checkpoint: {
          ...snap.workspace.checkpoint!,
          status: 'CERTIFIED_CLEAN',
        },
        breakerHealth: {
          hasData: true,
          blocked: true,
          maxStreak: 3,
          totalOscillations: 1,
          activeFindingsCount: 2,
          sessionKey: 'main:bad',
        },
        certifyStages: [
          {
            stage: 'lint',
            status: 'BLOCKED',
            activeCount: 2,
            maxStreak: 3,
            oscillations: 1,
            lastRecordedAt: '2026-12-14T12:00:00Z',
          },
          {
            stage: 'unit',
            status: 'FAIL',
            activeCount: 1,
            maxStreak: 1,
            oscillations: 0,
            lastRecordedAt: null,
          },
        ],
        attestation: {
          ...snap.workspace.attestation!,
          verdict: 'BLOQUEADO',
          integrity: 'tampered',
          diff_coverage: { status: 'FAIL', line_coverage_pct: null, branch_coverage_pct: 80.0 },
          hmac_sha256: 'hmac1234',
          blocking_reasons: ['BREAKER_STATE: streak=3'],
        },
        ciGateResult: {
          schema_version: '1.0.0',
          provider: 'azure',
          tier: 'enterprise',
          lang: 'es',
          verdict: 'FAIL',
          exit_code: 1,
          blast_plan_tier: 'HIGH',
          estimated_savings_pct: 10,
          graph: 'ready',
          skipped_gates: 0,
          sarif_path: '',
          verdict_sha: '',
          exports: '',
        },
      },
      ast: {
        ...snap.ast,
        warnings: ['graphify-out/graph.json truncated'],
        truncated: true,
        selectedNodeId: snap.ast.nodes[0]?.id ?? null,
        cycleNodeIds: [snap.ast.nodes[0]?.id ?? '', snap.ast.nodes[1]?.id ?? ''],
        cycleEdges: [
          {
            source: snap.ast.nodes[0]?.id ?? '',
            target: snap.ast.nodes[1]?.id ?? '',
            relation: 'calls',
          },
        ],
        hasBoundariesConfig: true,
        boundaryViolations: [
          {
            kind: 'layers',
            source: snap.ast.nodes[0]?.id ?? '',
            target: snap.ast.nodes[2]?.id ?? '',
            sourceFile: 'src/domain/a.ts',
            targetFile: 'src/api/b.ts',
            ruleLabel: 'src/domain -> src/api',
            message: 'Layer boundary violation (src/domain -> src/api)',
          },
        ],
      },
      forensics: {
        ...snap.forensics,
        warnings: ['corrupt extra report'],
        skillTimeline: [],
        tokenAndTurnStats: { ...snap.forensics.tokenAndTurnStats, top_tools: [] },
        findings: [
          {
            dimension: 'rule_zero_violations',
            severity: 'HIGH',
            citation: 's.jsonl:1',
            lineNumber: 1,
            message: 'Host test execution detected',
          },
        ],
      },
      sarif: {
        ...snap.sarif,
        warnings: ['broken.sarif skipped'],
        qaIgnoreScanTruncated: true,
        findings: [
          ...snap.sarif.findings,
          {
            ruleId: 'R-CRIT',
            severity: 'CRITICAL',
            engine: 'trivy',
            file: 'Dockerfile',
            line: 1,
            message: 'Critical base CVE',
            suppressed: false,
          },
        ],
      },
    });
    const wrapper = mount(StudioApp, { props: { client: degradedClient } });
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain('Invalid JSON object');
    expect(wrapper.text()).toContain('DEGRADADO');
    expect(wrapper.text()).toContain('BLOQUEADO');
    expect(wrapper.find('[data-testid="attestation-integrity-badge"]').text()).toContain(
      'TAMPERED'
    );
    expect(wrapper.find('[data-testid="ci-gate-card"]').text()).toContain('azure');
    expect(wrapper.text()).toContain('HMAC-SHA256: hmac1234');
    expect(wrapper.text()).toContain('FAIL');

    await wrapper.find('#tab-ast').trigger('click');
    expect(wrapper.text()).toContain('truncado');
    expect(wrapper.find('[data-testid="ast-cycle-badge"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="ast-boundaries-summary"]').text()).toContain(
      'Layer boundary violation'
    );

    await wrapper.find('#tab-forensics').trigger('click');
    expect(wrapper.text()).toContain('corrupt extra report');
    expect(wrapper.text()).toContain('HIGH');

    await wrapper.find('#tab-sarif').trigger('click');
    expect(wrapper.text()).toContain('broken.sarif skipped');
    expect(wrapper.find('[data-testid="sarif-truncated-badge"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('CRITICAL');
  });

  it('exercises AstExplorerPanel reactive query prop, clean boundaries, empty selection, and error handlers in StudioApp', async () => {
    const snap = createDefaultStandaloneSnapshot();
    const minimalNode = {
      id: 'bare-node',
      label: 'bareSymbol',
      sourceFile: '',
      sourceLocation: '',
      kind: 'symbol',
      community: 0,
      inDegree: 0,
      outDegree: 0,
    };
    const panel = mount(AstExplorerPanel, {
      props: {
        graph: {
          ...snap.ast,
          query: 'initial',
          nodes: [minimalNode],
          edges: [],
          selectedNodeId: null,
          incomingCallers: [],
          outgoingCallees: [],
          incomingImpactIds: [],
          outgoingImpactIds: [],
          hasBoundariesConfig: true,
          boundaryViolations: [],
        },
        canSendFocus: false,
        locale: 'en',
      },
    });
    expect(panel.find('[data-testid="send-focus-btn"]').exists()).toBe(false);
    expect(panel.text()).toContain('Select a node');
    expect(panel.text()).toContain('0 architectural boundary violations');

    await panel.setProps({
      graph: {
        ...snap.ast,
        query: 'updated-query',
        nodes: [minimalNode],
        edges: [],
        selectedNodeId: 'bare-node',
        incomingCallers: [],
        outgoingCallees: [],
        incomingImpactIds: [],
        outgoingImpactIds: [],
        hasBoundariesConfig: false,
        boundaryViolations: [],
      },
      canSendFocus: true,
      locale: 'es',
    });
    await flushPromises();
    expect((panel.find('#ast-search').element as HTMLInputElement).value).toBe('updated-query');
    await panel.find('[data-testid="send-focus-btn"]').trigger('click');
    expect(panel.emitted('send-focus')).toHaveLength(1);
    const hopSelect = panel.find('#ast-hop-select');
    await hopSelect.setValue('invalid-hop');
    expect(panel.emitted('hop-change')?.[0]).toEqual([1]);

    // Verify StudioApp handles listWorkspaces / AST / SARIF client rejection & null-selection pagination
    const failingClient: StudioClient = {
      ...createStandaloneStudioClient(snap),
      listWorkspaces: () => Promise.reject(new Error('list error')),
      loadAstGraph: () => Promise.reject(new Error('ast failed')),
      loadSarifSummary: () => Promise.reject(new Error('sarif failed')),
    };
    const errWrap = mount(StudioApp, { props: { client: failingClient } });
    await flushPromises();
    expect(errWrap.find('[data-testid="bridge-error-banner"]').text()).toContain('ast failed');
    await errWrap.find('#tab-ast').trigger('click');
    await errWrap.find('#ast-search').setValue('abc');
    await flushPromises();
    expect(errWrap.find('[data-testid="bridge-error-banner"]').text()).toContain('ast failed');
    await errWrap.find('#tab-sarif').trigger('click');
    await errWrap.find('#sarif-search-input').setValue('abc');
    await flushPromises();
    expect(errWrap.find('[data-testid="bridge-error-banner"]').text()).toContain('sarif failed');

    const nullSelSnap = {
      ...snap,
      ast: {
        ...snap.ast,
        selectedNodeId: null,
        page: 1,
        totalPages: 2,
      },
    };
    const multiEmptyDefault: StudioClient = {
      ...createStandaloneStudioClient(nullSelSnap),
      loadAstGraph: () => Promise.resolve(nullSelSnap.ast),
      listWorkspaces: () =>
        Promise.resolve({
          defaultWorkspacePath: '',
          workspaces: [
            { name: 'ws-a', path: '/ws/a', isDefault: true },
            { name: 'ws-b', path: '/ws/b', isDefault: false },
          ],
        }),
    };
    const multiWrap = mount(StudioApp, { props: { client: multiEmptyDefault } });
    await flushPromises();
    await multiWrap.find('[data-testid="workspace-selector"]').setValue('');
    await flushPromises();
    await multiWrap.find('#tab-ast').trigger('click');
    await multiWrap.find('#ast-page-next').trigger('click');
    await multiWrap.find('#ast-hop-select').setValue('2');
    await flushPromises();
    expect(multiWrap.find('#ast-svg').exists()).toBe(true);
  });

  it('mounts GatesPanel, ForensicsPanel, and SarifPanel directly as isolated units', () => {
    const snap = createDefaultStandaloneSnapshot();

    const gates = mount(GatesPanel, {
      props: {
        state: {
          ...snap.workspace,
          attestation: { ...snap.workspace.attestation!, integrity: 'unverified' },
          ciGateResult: {
            schema_version: '1.0.0',
            provider: 'gitlab',
            tier: 'enterprise',
            lang: 'en',
            verdict: 'SKIPPED',
            exit_code: 0,
            blast_plan_tier: 'LOW',
            estimated_savings_pct: 20,
            graph: 'ready',
            skipped_gates: 1,
            sarif_path: '',
            verdict_sha: '',
            exports: '',
          },
        },
        locale: 'en',
      },
    });
    expect(gates.text()).toContain('APTO PARA MERGE');
    expect(gates.text()).toContain('UNVERIFIED');
    expect(gates.text()).toContain('SKIPPED');

    const forensics = mount(ForensicsPanel, { props: { forensics: snap.forensics } });
    expect(forensics.text()).toContain('qa-11x-architect');
    expect(forensics.text()).toContain('read_file');

    const sarif = mount(SarifPanel, { props: { sarif: snap.sarif } });
    expect(sarif.text()).toContain('SEC-PATH-01');
    expect(sarif.text()).toContain('Supresiones / qa-11x-ignore');
  });

  it('REQ-001, REQ-002 & REQ-004: renders SARIF baseline pills, AST mutation summary, and Cosign sidecar badges in EN and ES', () => {
    const snap = createDefaultStandaloneSnapshot();

    // SarifPanel baseline pills including forbidden + expired + baselined + active (EN & ES)
    const sarifEn = mount(SarifPanel, {
      props: {
        locale: 'en',
        sarif: {
          ...snap.sarif,
          baseline: {
            present: true,
            activeCount: 1,
            baselinedCount: 1,
            expiredCount: 1,
            forbiddenCount: 1,
          },
          findings: [
            ...snap.sarif.findings,
            {
              ruleId: 'SEC-06',
              severity: 'HIGH',
              engine: 'opengrep',
              file: 'src/secret.ts',
              line: 5,
              message: 'Forbidden baseline finding',
              suppressed: false,
              baselineStatus: 'forbidden',
            },
          ],
        },
      },
    });
    expect(sarifEn.find('[data-testid="sarif-baseline-bar"]').exists()).toBe(true);
    expect(sarifEn.find('[data-testid="baseline-active-pill"]').text()).toContain('Active: 1');
    expect(sarifEn.find('[data-testid="baseline-baselined-pill"]').text()).toContain(
      'Baselined: 1'
    );
    expect(sarifEn.find('[data-testid="baseline-expired-pill"]').text()).toContain('Expired: 1');
    expect(sarifEn.find('[data-testid="baseline-forbidden-pill"]').text()).toContain(
      'Forbidden: 1'
    );
    expect(sarifEn.text()).toContain('FORBIDDEN');

    const sarifNoExpired = mount(SarifPanel, {
      props: {
        locale: 'es',
        sarif: {
          ...snap.sarif,
          baseline: {
            present: true,
            activeCount: 2,
            baselinedCount: 0,
            expiredCount: 0,
            forbiddenCount: 0,
          },
        },
      },
    });
    expect(sarifNoExpired.find('[data-testid="baseline-expired-pill"]').classes()).toContain(
      'badge-info'
    );
    expect(sarifNoExpired.find('[data-testid="baseline-forbidden-pill"]').exists()).toBe(false);

    // GatesPanel: valid, invalid, absent Cosign sidecar & PASSED/FAILED/UNKNOWN mutation summary
    const gatesPass = mount(GatesPanel, { props: { state: snap.workspace, locale: 'en' } });
    expect(gatesPass.find('[data-testid="mutation-summary-card"]').exists()).toBe(true);
    expect(gatesPass.find('[data-testid="mutation-msi-badge"]').text()).toContain('91.5%');
    expect(gatesPass.find('[data-testid="cosign-sidecar-badge"]').text()).toContain(
      'COSIGN SIDECAR VALID'
    );

    const gatesFail = mount(GatesPanel, {
      props: {
        locale: 'es',
        state: {
          ...snap.workspace,
          mutationSummary: { mode: 'full', msiPct: 65.0, status: 'FAILED', scopeFilesCount: 5 },
          cosignSidecar: {
            present: true,
            validBundle: false,
            bundlePath: '.agents/artifacts/pr_verdict_attestation.json.cosign.bundle',
          },
        },
      },
    });
    expect(gatesFail.find('[data-testid="mutation-status-badge"]').classes()).toContain(
      'badge-danger'
    );
    expect(gatesFail.find('[data-testid="cosign-sidecar-badge"]').text()).toContain(
      'COSIGN SIDECAR INVÁLIDO'
    );

    const gatesNullMsiAbsent = mount(GatesPanel, {
      props: {
        locale: 'en',
        state: {
          ...snap.workspace,
          mutationSummary: { mode: 'full', msiPct: null, status: 'UNKNOWN', scopeFilesCount: 0 },
          cosignSidecar: { present: false, validBundle: false, bundlePath: null },
        },
      },
    });
    expect(gatesNullMsiAbsent.find('[data-testid="mutation-status-badge"]').classes()).toContain(
      'badge-info'
    );
    expect(gatesNullMsiAbsent.find('[data-testid="mutation-msi-badge"]').text()).toContain('N/A');
    expect(gatesNullMsiAbsent.find('[data-testid="cosign-sidecar-badge"]').text()).toContain(
      'NO COSIGN SIDECAR'
    );
  });

  it('SPEC-UI-V130 REQ-002: renders collapsible SARIF codeFlows in EN/ES only when present', () => {
    const snap = createDefaultStandaloneSnapshot();
    const esPanel = mount(SarifPanel, { props: { sarif: snap.sarif, locale: 'es' } });
    const disclosures = esPanel.findAll('[data-testid="sarif-codeflows-details"]');
    expect(disclosures).toHaveLength(1);
    expect(disclosures[0].find('summary').text()).toContain('Flujo de datos (2 paso(s))');
    const steps = disclosures[0].findAll('ol.code-flow-steps li');
    expect(steps).toHaveLength(2);
    expect(steps[0].text()).toContain('src/server/studioServer.ts:214');

    const enPanel = mount(SarifPanel, { props: { sarif: snap.sarif, locale: 'en' } });
    expect(enPanel.find('[data-testid="sarif-codeflows-details"] summary').text()).toContain(
      'Data flow (2 step(s))'
    );

    const noFlowPanel = mount(SarifPanel, {
      props: {
        locale: 'en',
        sarif: {
          ...snap.sarif,
          findings: snap.sarif.findings.map(({ codeFlows: _omit, ...rest }) => rest),
        },
      },
    });
    expect(noFlowPanel.find('[data-testid="sarif-codeflows-details"]').exists()).toBe(false);
  });
});
