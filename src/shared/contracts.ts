// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

export type StudioTab = 'gates' | 'ast' | 'forensics' | 'sarif';

export type WorkspaceMode = 'virgin' | 'nominal' | 'degraded';

export type StudioLocale = 'en' | 'es';

export type AttestationIntegrity = 'valid' | 'tampered' | 'unverified';

export type BoundaryRuleKind = 'layers' | 'independence' | 'forbidden';

export type ForensicDimension =
  | 'skill_timeline'
  | 'rule_zero_violations'
  | 'repeated_work'
  | 'token_and_turn_stats'
  | 'plan_and_evidence_gaps';

export type ForensicSeverity = 'INFO' | 'MEDIUM' | 'HIGH';

export type SarifSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type SarifBaselineStatus = 'active' | 'baselined' | 'expired' | 'forbidden';

export type MutationMode = 'full' | 'incremental';

export interface SarifBaselineSummary {
  readonly present: boolean;
  readonly activeCount: number;
  readonly baselinedCount: number;
  readonly expiredCount: number;
  readonly forbiddenCount: number;
}

export interface MutationSummaryInfo {
  readonly mode: MutationMode;
  readonly msiPct: number | null;
  readonly status: string;
  readonly scopeFilesCount: number;
}

export interface CosignSidecarInfo {
  readonly present: boolean;
  readonly validBundle: boolean;
  readonly bundlePath: string | null;
}

export const STUDIO_RESOURCE_URI = 'ui://qa-11x/studio.html' as const;
export const STUDIO_MIME_TYPE = 'text/html;profile=mcp-app' as const;
export const STUDIO_TITLE = 'QA-11X Studio' as const;
export const DEFAULT_AST_MAX_NODES = 150;
export const HARD_AST_MAX_NODES = 250;
export const DEFAULT_AST_HOP_DEPTH = 1;
export const MAX_AST_HOP_DEPTH = 4;
export const DEFAULT_SARIF_PAGE_SIZE = 50;
export const MAX_SARIF_PAGE_SIZE = 100;
export const MAX_SARIF_CODE_FLOWS = 5;
export const MAX_SARIF_THREAD_FLOW_STEPS = 32;

export const FORENSIC_DIMENSIONS: readonly ForensicDimension[] = [
  'skill_timeline',
  'rule_zero_violations',
  'repeated_work',
  'token_and_turn_stats',
  'plan_and_evidence_gaps',
];

export const SARIF_SEVERITIES: readonly SarifSeverity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export interface WorkspaceConfigSummary {
  readonly schemaVersion: number | null;
  readonly tier: string;
  readonly tierConfirmedByUser: boolean;
  readonly stacks: readonly string[];
  readonly lang: string;
}

export interface CertifyStageSummary {
  readonly stage: string;
  readonly status: 'PASS' | 'FAIL' | 'BLOCKED';
  readonly activeCount: number;
  readonly maxStreak: number;
  readonly oscillations: number;
  readonly lastRecordedAt: string | null;
}

export interface BreakerHealthSummary {
  readonly hasData: boolean;
  readonly blocked: boolean;
  readonly maxStreak: number;
  readonly totalOscillations: number;
  readonly activeFindingsCount: number;
  readonly sessionKey: string | null;
}

export interface DiffCoverageSummary {
  readonly status: string;
  readonly line_coverage_pct: number | null;
  readonly branch_coverage_pct: number | null;
}

export interface ReleaseGateSummary {
  readonly decision: string;
  readonly scope: string;
}

export interface PrVerdictAttestationSummary {
  readonly verdict: string;
  readonly risk_level: string;
  readonly generated_at_utc: string;
  readonly git_head_sha: string;
  readonly git_tree_sha: string;
  readonly worktree_clean: boolean;
  readonly manifest_sha256: string | null;
  readonly diff_coverage: DiffCoverageSummary;
  readonly release_gate: ReleaseGateSummary;
  readonly breaker_health: {
    readonly blocked: boolean;
    readonly max_streak: number;
    readonly total_oscillations: number;
  };
  readonly blocking_reasons: readonly string[];
  readonly attestation_sha256: string;
  readonly integrity: AttestationIntegrity;
  readonly hmac_sha256?: string;
  readonly hmac_verified?: boolean;
}

export interface CiGateResultSummary {
  readonly schema_version: string;
  readonly provider: string;
  readonly tier: string;
  readonly lang: string;
  readonly verdict: string;
  readonly exit_code: number;
  readonly blast_plan_tier: string;
  readonly estimated_savings_pct: number;
  readonly graph: string;
  readonly skipped_gates: number;
  readonly sarif_path: string;
  readonly verdict_sha: string;
  readonly exports: string;
  readonly mutation_msi_pct?: number | null;
  readonly mutation_mode?: 'full' | 'incremental';
}

export interface LastScriptRunSummary {
  readonly cmd: string;
  readonly exit_code: number;
  readonly timestamp: string;
  readonly summary_1line: string;
}

export interface SessionCheckpointSummary {
  readonly schema_version: string;
  readonly status: 'IN_PROGRESS' | 'CERTIFIED_CLEAN';
  readonly updated_at: string;
  readonly branch: string;
  readonly base_sha: string;
  readonly task_id: string;
  readonly active_step: string;
  readonly intent_140chars: string;
  readonly completed_steps: readonly string[];
  readonly planned_steps: readonly string[];
  readonly spec_path?: string;
  readonly last_script_run: LastScriptRunSummary | null;
}

export interface WorkspaceStatePayload {
  readonly workspaceName: string;
  readonly workspacePath: string;
  readonly mode: WorkspaceMode;
  readonly loadedAt: string;
  readonly warnings: readonly string[];
  readonly config: WorkspaceConfigSummary | null;
  readonly checkpoint: SessionCheckpointSummary | null;
  readonly activeTaskPreview: string | null;
  readonly breakerHealth: BreakerHealthSummary;
  readonly certifyStages: readonly CertifyStageSummary[];
  readonly attestation: PrVerdictAttestationSummary | null;
  readonly ciGateResult: CiGateResultSummary | null;
  readonly mutationSummary?: MutationSummaryInfo | null;
  readonly cosignSidecar?: CosignSidecarInfo;
}

export interface WorkspaceListEntry {
  readonly name: string;
  readonly path: string;
  readonly isDefault: boolean;
}

export interface WorkspaceListPayload {
  readonly defaultWorkspacePath: string;
  readonly workspaces: readonly WorkspaceListEntry[];
}

export interface AstGraphNode {
  readonly id: string;
  readonly label: string;
  readonly sourceFile: string;
  readonly sourceLocation: string;
  readonly kind: string;
  readonly community: number;
  readonly inDegree: number;
  readonly outDegree: number;
}

export interface AstGraphEdge {
  readonly source: string;
  readonly target: string;
  readonly relation: string;
}

export interface AstBoundaryViolation {
  readonly kind: BoundaryRuleKind;
  readonly source: string;
  readonly target: string;
  readonly sourceFile: string;
  readonly targetFile: string;
  readonly ruleLabel: string;
  readonly message: string;
}

export interface AstGraphPayload {
  readonly workspaceName: string;
  readonly mode: WorkspaceMode;
  readonly warnings: readonly string[];
  readonly totalNodes: number;
  readonly totalEdges: number;
  readonly truncated: boolean;
  readonly maxNodes: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly hopDepth: number;
  readonly query: string;
  readonly nodes: readonly AstGraphNode[];
  readonly edges: readonly AstGraphEdge[];
  readonly selectedNodeId: string | null;
  readonly incomingCallers: readonly AstGraphNode[];
  readonly outgoingCallees: readonly AstGraphNode[];
  readonly incomingImpactIds: readonly string[];
  readonly outgoingImpactIds: readonly string[];
  readonly cycleNodeIds: readonly string[];
  readonly cycleEdges: readonly AstGraphEdge[];
  readonly boundaryViolations: readonly AstBoundaryViolation[];
  readonly hasBoundariesConfig: boolean;
}

export interface ForensicFindingItem {
  readonly dimension: ForensicDimension;
  readonly severity: ForensicSeverity;
  readonly citation: string;
  readonly lineNumber: number;
  readonly message: string;
}

export interface TokenAndTurnStatsSummary {
  readonly total_events: number;
  readonly tool_calls: number;
  readonly approx_tokens: number;
  readonly top_tools: readonly { readonly tool: string; readonly count: number }[];
}

export interface SkillTimelineItem {
  readonly skill: string;
  readonly citation: string;
}

export interface SessionForensicsPayload {
  readonly workspaceName: string;
  readonly mode: WorkspaceMode;
  readonly warnings: readonly string[];
  readonly sourceFile: string | null;
  readonly schemaVersion: string | null;
  readonly redactLevel: string | null;
  readonly transcriptPath: string | null;
  readonly skillTimeline: readonly SkillTimelineItem[];
  readonly tokenAndTurnStats: TokenAndTurnStatsSummary;
  readonly dimensionsSummary: Readonly<Record<ForensicDimension, number>>;
  readonly findings: readonly ForensicFindingItem[];
  readonly totalFindings: number;
  readonly truncated: boolean;
}

export interface SarifCodeFlowStep {
  readonly file: string;
  readonly line: number;
  readonly message?: string;
}

export interface SarifCodeFlow {
  readonly message?: string;
  readonly steps: readonly SarifCodeFlowStep[];
}

export interface SarifFindingItem {
  readonly ruleId: string;
  readonly severity: SarifSeverity;
  readonly engine: string;
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly suppressed: boolean;
  readonly fingerprint?: string;
  readonly baselineStatus?: SarifBaselineStatus;
  readonly codeFlows?: readonly SarifCodeFlow[];
}

export interface SarifSummaryPayload {
  readonly workspaceName: string;
  readonly mode: WorkspaceMode;
  readonly warnings: readonly string[];
  readonly filesScanned: readonly string[];
  readonly severityCounts: Readonly<Record<SarifSeverity, number>>;
  readonly suppressionsCount: number;
  readonly qaIgnoreCount: number;
  readonly qaIgnoreScanTruncated: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly totalFindings: number;
  readonly totalPages: number;
  readonly findings: readonly SarifFindingItem[];
  readonly baseline?: SarifBaselineSummary;
}

export interface StudioOpenPayload {
  readonly initialTab: StudioTab;
  readonly workspaceName: string;
  readonly workspacePath: string;
  readonly tier: string;
  readonly verdict: string | null;
  readonly breakerBlocked: boolean;
  readonly hasAstGraph: boolean;
  readonly hasForensics: boolean;
  readonly sarifFilesCount: number;
}
