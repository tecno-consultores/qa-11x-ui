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
import {
  clampAstZoom,
  computeAstSvgLayout,
  truncateSvgText,
} from '../../src/app/utils/astLayout.js';

function createVirginSnapshot(): StandaloneStudioSnapshot {
  return {
    workspace: {
      workspaceName: 'virgin-repo',
      workspacePath: '/workspace/virgin-repo',
      mode: 'virgin',
      loadedAt: '2026-12-13T12:00:00Z',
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
    },
    ast: {
      workspaceName: 'virgin-repo',
      mode: 'virgin',
      warnings: [],
      totalNodes: 0,
      totalEdges: 0,
      truncated: false,
      maxNodes: 150,
      query: '',
      nodes: [],
      edges: [],
      selectedNodeId: null,
      incomingCallers: [],
      outgoingCallees: [],
    },
    forensics: {
      workspaceName: 'virgin-repo',
      mode: 'virgin',
      warnings: [],
      sourceFile: null,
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
      page: 1,
      pageSize: 50,
      totalFindings: 0,
      totalPages: 1,
      findings: [],
    },
  };
}

describe('AST layout math & studioBridge', () => {
  it('clamps zoom to [0.35, 2.5], truncates labels, and computes layered SVG layout', () => {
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
    const layout = computeAstSvgLayout(snap.ast.nodes, sameColEdges, snap.ast.selectedNodeId);
    expect(layout.nodes).toHaveLength(snap.ast.nodes.length);
    expect(layout.edges).toHaveLength(snap.ast.edges.length + 3);
    expect(layout.edges.some((e) => e.role === 'incoming')).toBe(true);
    expect(layout.edges.some((e) => e.role === 'outgoing')).toBe(true);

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

describe('StudioApp Vue 3 Components — Trimodal & Interactive Flows', () => {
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

  it('supports Nominal interactions: tabs, keyboard nav, refresh, theme toggle, AST selection/zoom/focus, Forensics & SARIF filters/pagination', async () => {
    const snap = createDefaultStandaloneSnapshot();
    const baseClient = createStandaloneStudioClient({
      ...snap,
      sarif: { ...snap.sarif, pageSize: 2, totalPages: 2 },
    });
    const loadWorkspaceSpy = vi.spyOn(baseClient, 'loadWorkspaceState');
    const sendFocusSpy = vi.spyOn(baseClient, 'sendFocusToChat');

    const wrapper = mount(StudioApp, { props: { client: baseClient } });
    await flushPromises();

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

    // Keyboard navigation across tabs (including ignored key)
    await wrapper.find('#tab-gates').trigger('keydown', { key: 'Escape' });
    await wrapper.find('#tab-gates').trigger('keydown', { key: 'ArrowRight' });
    expect(wrapper.find('#panel-ast').exists()).toBe(true);

    // AST zoom controls, keyboard shortcuts, node selection via click/Enter/Space & caller/callee buttons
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

    // Return to node with callers & callees and click both incoming & outgoing lists
    await svgNodes[0]?.trigger('click');
    await flushPromises();
    const listBtns = wrapper.findAll('#ast-detail-panel button.list-item-btn');
    expect(listBtns.length).toBeGreaterThanOrEqual(3);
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

  it('displays Degraded warnings, BLOQUEADO verdict, FAIL/HIGH badges, and empty-selection AST state cleanly', async () => {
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
            lastRecordedAt: '2026-12-13T12:00:00Z',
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
          hmac_sha256: 'hmac1234',
          blocking_reasons: ['BREAKER_STATE: streak=3'],
        },
      },
      ast: {
        ...snap.ast,
        warnings: ['graphify-out/graph.json truncated'],
        truncated: true,
        selectedNodeId: null,
        incomingCallers: [],
        outgoingCallees: [],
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
    expect(wrapper.text()).toContain('HMAC-SHA256: hmac1234');
    expect(wrapper.text()).toContain('FAIL');

    await wrapper.find('#tab-ast').trigger('click');
    expect(wrapper.text()).toContain('truncado');
    expect(wrapper.text()).toContain('graphify-out/graph.json truncated');

    await wrapper.find('#tab-forensics').trigger('click');
    expect(wrapper.text()).toContain('corrupt extra report');
    expect(wrapper.text()).toContain('HIGH');

    await wrapper.find('#tab-sarif').trigger('click');
    expect(wrapper.text()).toContain('broken.sarif skipped');
    expect(wrapper.text()).toContain('CRITICAL');
  });

  it('exercises AstExplorerPanel reactive query prop, empty selection, and hidden send-focus button', async () => {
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
        },
        canSendFocus: false,
      },
    });
    expect(panel.find('[data-testid="send-focus-btn"]').exists()).toBe(false);
    expect(panel.text()).toContain('Selecciona un nodo');

    await panel.setProps({
      graph: {
        ...snap.ast,
        query: 'updated-query',
        nodes: [minimalNode],
        edges: [],
        selectedNodeId: 'bare-node',
        incomingCallers: [],
        outgoingCallees: [],
      },
      canSendFocus: true,
    });
    await flushPromises();
    expect((panel.find('#ast-search').element as HTMLInputElement).value).toBe('updated-query');
    await panel.find('[data-testid="send-focus-btn"]').trigger('click');
    expect(panel.emitted('send-focus')).toHaveLength(1);
  });

  it('mounts GatesPanel, ForensicsPanel, and SarifPanel directly as isolated units', () => {
    const snap = createDefaultStandaloneSnapshot();

    const gates = mount(GatesPanel, { props: { state: snap.workspace } });
    expect(gates.text()).toContain('APTO PARA MERGE');
    expect(gates.text()).toContain('QA11X-STUDIO-DEMO');

    const forensics = mount(ForensicsPanel, { props: { forensics: snap.forensics } });
    expect(forensics.text()).toContain('qa-11x-architect');
    expect(forensics.text()).toContain('read_file');

    const sarif = mount(SarifPanel, { props: { sarif: snap.sarif } });
    expect(sarif.text()).toContain('SEC-PATH-01');
    expect(sarif.text()).toContain('Supresiones / qa-11x-ignore');
  });
});
