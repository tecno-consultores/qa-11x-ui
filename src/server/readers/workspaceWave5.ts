// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Read-only Wave 5 artifact parsers: mutation_summary.json (I8) & detached .cosign.bundle (I1).

import type {
  CosignSidecarInfo,
  MutationMode,
  MutationSummaryInfo,
} from '../../shared/contracts.js';
import { isPlainRecord, readStringField } from '../security.js';

export const MUTATION_SUMMARY_REL = '.agents/.cache/mutation_summary.json';
export const COSIGN_BUNDLE_REL = '.agents/artifacts/pr_verdict_attestation.json.cosign.bundle';

const MUTATION_SCHEMA_VERSION = '1.0';
const VALID_MUTATION_MODES = new Set<string>(['full', 'incremental', 'skipped']);

export interface OptionalJsonOutcome {
  readonly data: Record<string, unknown> | null;
  readonly present: boolean;
  readonly degraded: boolean;
}

export interface MutationSummaryOutcome {
  readonly summary: MutationSummaryInfo | null;
  readonly present: boolean;
  readonly degraded: boolean;
}

export interface CosignSidecarOutcome {
  readonly sidecar: CosignSidecarInfo;
  readonly present: boolean;
  readonly degraded: boolean;
}

function isValidMsiNumber(rawVal: unknown): rawVal is number {
  return typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 0 && rawVal <= 100;
}

function parseOptionalMsiPct(
  rawVal: unknown,
  warnings: string[]
): { readonly value: number | null; readonly valid: boolean } {
  if (rawVal === null || rawVal === undefined) {
    return { value: null, valid: true };
  }
  if (isValidMsiNumber(rawVal)) {
    return { value: Math.round(rawVal * 100) / 100, valid: true };
  }
  warnings.push(`${MUTATION_SUMMARY_REL}: Invalid mutation_msi_pct (expected 0..100 or null).`);
  return { value: null, valid: false };
}

function parseMutationMode(rawVal: unknown, warnings: string[]): MutationMode | null {
  if (typeof rawVal === 'string' && VALID_MUTATION_MODES.has(rawVal)) {
    return rawVal as MutationMode;
  }
  warnings.push(`${MUTATION_SUMMARY_REL}: Invalid mutation_mode.`);
  return null;
}

function parseMutationPayload(
  data: Record<string, unknown>,
  warnings: string[]
): MutationSummaryOutcome {
  const schemaVer = readStringField(data, 'schema_version', '');
  if (schemaVer !== MUTATION_SCHEMA_VERSION) {
    warnings.push(`${MUTATION_SUMMARY_REL}: Unsupported schema_version '${schemaVer}'.`);
    return { summary: null, present: true, degraded: true };
  }
  const mode = parseMutationMode(data.mutation_mode, warnings);
  const msiCheck = parseOptionalMsiPct(data.mutation_msi_pct, warnings);
  if (!mode || !msiCheck.valid) {
    return { summary: null, present: true, degraded: true };
  }
  const scopeFilesCount = Array.isArray(data.scope_files) ? data.scope_files.length : 0;
  return {
    summary: {
      mode,
      msiPct: msiCheck.value,
      status: readStringField(data, 'status', 'UNKNOWN'),
      scopeFilesCount,
    },
    present: true,
    degraded: false,
  };
}

export function parseMutationSummaryOutcome(
  res: OptionalJsonOutcome,
  warnings: string[]
): MutationSummaryOutcome {
  if (!res.present) {
    return { summary: null, present: false, degraded: false };
  }
  if (!res.data) {
    return { summary: null, present: true, degraded: true };
  }
  return parseMutationPayload(res.data, warnings);
}

function hasValidCosignEnvelope(data: Record<string, unknown>): boolean {
  return isPlainRecord(data.messageSignature) || isPlainRecord(data.dsseEnvelope);
}

export function parseCosignSidecarOutcome(
  res: OptionalJsonOutcome,
  warnings: string[]
): CosignSidecarOutcome {
  if (!res.present) {
    return {
      sidecar: { present: false, validBundle: false, bundlePath: null },
      present: false,
      degraded: false,
    };
  }
  if (!res.data || !hasValidCosignEnvelope(res.data)) {
    if (res.data) {
      warnings.push(
        `${COSIGN_BUNDLE_REL}: Missing messageSignature or dsseEnvelope in Cosign bundle.`
      );
    }
    return {
      sidecar: { present: true, validBundle: false, bundlePath: COSIGN_BUNDLE_REL },
      present: true,
      degraded: true,
    };
  }
  return {
    sidecar: { present: true, validBundle: true, bundlePath: COSIGN_BUNDLE_REL },
    present: true,
    degraded: false,
  };
}

function parseCiGateMode(raw: unknown): 'full' | 'incremental' | undefined {
  return raw === 'full' || raw === 'incremental' ? raw : undefined;
}

function parseCiGateMsi(raw: unknown): number | undefined {
  return isValidMsiNumber(raw) ? Math.round(raw * 100) / 100 : undefined;
}

export function extractCiGateMutationFields(raw: Record<string, unknown>): {
  readonly mutation_msi_pct?: number | null;
  readonly mutation_mode?: 'full' | 'incremental';
} {
  const validMode = parseCiGateMode(raw.mutation_mode);
  const validMsi = parseCiGateMsi(raw.mutation_msi_pct);
  return {
    ...(validMsi !== undefined ? { mutation_msi_pct: validMsi } : {}),
    ...(validMode !== undefined ? { mutation_mode: validMode } : {}),
  };
}
