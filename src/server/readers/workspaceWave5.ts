// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Read-only Wave 5 artifact parsers: mutation_summary.json (I8) & detached .cosign.bundle (I1).

import * as crypto from 'node:crypto';
import type {
  CosignSidecarInfo,
  MutationMode,
  MutationSummaryInfo,
} from '../../shared/contracts.js';
import { isPlainRecord, parseJsonSafe, readStringField } from '../security.js';

export const MUTATION_SUMMARY_REL = '.agents/.cache/mutation_summary.json';
export const COSIGN_BUNDLE_REL = '.agents/artifacts/pr_verdict_attestation.json.cosign.bundle';

const MUTATION_SCHEMA_VERSION = '1.0';
const VALID_MUTATION_MODES = new Set<string>(['full', 'incremental']);
const BASE64_CHARS_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const COSIGN_HASH_ALGS: Readonly<Record<string, string | undefined>> = {
  SHA2_256: 'sha256',
  SHA256: 'sha256',
  SHA2_384: 'sha384',
  SHA384: 'sha384',
  SHA2_512: 'sha512',
  SHA512: 'sha512',
};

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
  warnings.push(`${MUTATION_SUMMARY_REL}: Invalid mutation_mode (expected full|incremental).`);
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

function isStrictBase64String(value: string): boolean {
  if (value.length === 0 || value.length % 4 !== 0) {
    return false;
  }
  return BASE64_CHARS_RE.test(value);
}

function decodeStrictBase64(raw: unknown): Buffer | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!isStrictBase64String(trimmed)) {
    return null;
  }
  const decoded = Buffer.from(trimmed, 'base64');
  return decoded.toString('base64') === trimmed ? decoded : null;
}

function buffersEqualConstantTime(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resolveCosignHashAlgorithm(digestBlock: Record<string, unknown>): string | null {
  const rawAlg = readStringField(digestBlock, 'algorithm', '').toUpperCase();
  return COSIGN_HASH_ALGS[rawAlg] ?? null;
}

interface MessageDigestSpec {
  readonly hashAlg: string;
  readonly digest: Buffer;
}

function extractDigestBlock(digestBlock: Record<string, unknown>): MessageDigestSpec | null {
  const hashAlg = resolveCosignHashAlgorithm(digestBlock);
  const digest = decodeStrictBase64(digestBlock.digest);
  if (!hashAlg || !digest) {
    return null;
  }
  return { hashAlg, digest };
}

function extractMessageSigSpec(msgSig: Record<string, unknown>): MessageDigestSpec | null {
  if (!decodeStrictBase64(msgSig.signature)) {
    return null;
  }
  if (!isPlainRecord(msgSig.messageDigest)) {
    return null;
  }
  return extractDigestBlock(msgSig.messageDigest);
}

function validateMessageSignature(
  msgSig: Record<string, unknown>,
  targetBytes: Buffer
): string | null {
  const spec = extractMessageSigSpec(msgSig);
  if (!spec) {
    return 'Invalid or missing messageSignature signature, algorithm, or base64 digest.';
  }
  const actualDigest = crypto.createHash(spec.hashAlg).update(targetBytes).digest();
  return buffersEqualConstantTime(spec.digest, actualDigest)
    ? null
    : 'Cosign messageSignature digest mismatch against target attestation.';
}

function hasValidDsseSignature(entry: unknown): boolean {
  return isPlainRecord(entry) && decodeStrictBase64(entry.sig) !== null;
}

function hasValidDsseSignatures(rawSigs: unknown): boolean {
  if (!Array.isArray(rawSigs) || rawSigs.length === 0) {
    return false;
  }
  return rawSigs.every(hasValidDsseSignature);
}

function extractDssePayload(dsse: Record<string, unknown>): Buffer | null {
  if (!readStringField(dsse, 'payloadType', '') || !hasValidDsseSignatures(dsse.signatures)) {
    return null;
  }
  return decodeStrictBase64(dsse.payload);
}

function subjectEntryMatchesSha256(entry: unknown, targetSha256: Buffer): boolean {
  if (!isPlainRecord(entry) || !isPlainRecord(entry.digest)) {
    return false;
  }
  const declaredHex = readStringField(entry.digest, 'sha256', '').toLowerCase();
  if (!SHA256_HEX_RE.test(declaredHex)) {
    return false;
  }
  return buffersEqualConstantTime(Buffer.from(declaredHex, 'hex'), targetSha256);
}

function extractInTotoSubjects(payloadBytes: Buffer): unknown[] | null {
  const parsed = parseJsonSafe(payloadBytes.toString('utf8'));
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    return null;
  }
  return Array.isArray(parsed.value.subject) ? parsed.value.subject : null;
}

function dssePayloadMatchesTarget(payloadBytes: Buffer, targetBytes: Buffer): boolean {
  const targetSha256 = crypto.createHash('sha256').update(targetBytes).digest();
  const payloadSha256 = crypto.createHash('sha256').update(payloadBytes).digest();
  if (buffersEqualConstantTime(payloadSha256, targetSha256)) {
    return true;
  }
  const subjects = extractInTotoSubjects(payloadBytes);
  return subjects ? subjects.some((item) => subjectEntryMatchesSha256(item, targetSha256)) : false;
}

function validateDsseEnvelope(dsse: Record<string, unknown>, targetBytes: Buffer): string | null {
  const payloadBytes = extractDssePayload(dsse);
  if (!payloadBytes) {
    return 'Invalid dsseEnvelope (require payloadType, base64 payload, and base64 signatures).';
  }
  return dssePayloadMatchesTarget(payloadBytes, targetBytes)
    ? null
    : 'Cosign dsseEnvelope payload digest mismatch against target attestation.';
}

function validateCosignEnvelope(
  data: Record<string, unknown>,
  targetRawText: string | null
): string | null {
  if (targetRawText === null) {
    return 'Cannot verify Cosign bundle digest without readable pr_verdict_attestation.json.';
  }
  const targetBytes = Buffer.from(targetRawText, 'utf8');
  if (isPlainRecord(data.messageSignature)) {
    return validateMessageSignature(data.messageSignature, targetBytes);
  }
  if (isPlainRecord(data.dsseEnvelope)) {
    return validateDsseEnvelope(data.dsseEnvelope, targetBytes);
  }
  return 'Missing messageSignature or dsseEnvelope in Cosign bundle.';
}

function degradedCosignOutcome(): CosignSidecarOutcome {
  return {
    sidecar: { present: true, validBundle: false, bundlePath: COSIGN_BUNDLE_REL },
    present: true,
    degraded: true,
  };
}

export function parseCosignSidecarOutcome(
  res: OptionalJsonOutcome,
  targetRawText: string | null,
  warnings: string[]
): CosignSidecarOutcome {
  if (!res.present) {
    return {
      sidecar: { present: false, validBundle: false, bundlePath: null },
      present: false,
      degraded: false,
    };
  }
  if (!res.data) {
    return degradedCosignOutcome();
  }
  const errorMsg = validateCosignEnvelope(res.data, targetRawText);
  if (errorMsg) {
    warnings.push(`${COSIGN_BUNDLE_REL}: ${errorMsg}`);
    return degradedCosignOutcome();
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
