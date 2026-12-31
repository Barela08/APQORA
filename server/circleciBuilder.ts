import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import type { AppConfig, BuildLogEntry } from '../src/lib/types.js';
import { ARTIFACTS_DIR, DATA_DIR } from './store.js';
import { resolveSafeChildPath } from './security.js';
import { validateApkBuffer } from './apkBuilder.js';

export interface CircleCiConfig {
  token: string;
  projectSlug: string; // e.g. gh/Barela08/APQORA or circleci/<org>/<proj>
  branch: string;
  definitionId: string | null;
}

export interface CircleCiArtifactMetadata {
  buildId: string;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  artifactFilename: string;
  artifactSizeBytes: number;
  sha256Checksum: string;
  signingMode: 'release' | 'debug';
  signerFingerprint: string | null;
  completedAt: string;
}

export interface CircleCiPollResult {
  status: 'queued' | 'building' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stageLabel: string;
  logs: BuildLogEntry[];
  errorMessage: string | null;
  artifact?: {
    jobNumber: number;
    downloadToken: string;
    relativePath: string;
    filename: string;
    sizeBytes: number;
    sha256Checksum: string;
    apkVerified: boolean;
    signerFingerprint: string | null;
    signingMode: 'release' | 'debug';
    metadata: CircleCiArtifactMetadata;
  };
}

interface BuildPipelineMapEntry {
  pipelineId: string;
  pipelineNumber?: number;
  createdAt: string;
}

const PIPELINE_MAP_FILE = path.join(DATA_DIR, 'circleci-builds.json');
const memPipelineMap = new Map<string, BuildPipelineMapEntry>();

function logNow(level: BuildLogEntry['level'], stage: string, message: string): BuildLogEntry {
  return { timestamp: new Date().toISOString(), level, stage, message };
}

function cleanEnv(val: string | undefined): string {
  return (val || '').trim().replace(/^["']|["']$/g, '').trim();
}

const SLUG_REGEX = /^(gh|github|bb|bitbucket|circleci)\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

export function getCircleCiConfig(): CircleCiConfig | null {
  const token = cleanEnv(process.env.APQORA_CIRCLECI_TOKEN);
  if (!token) return null;

  let projectSlug = cleanEnv(process.env.APQORA_CIRCLECI_PROJECT_SLUG).replace(/^\/+|\/+$/g, '');
  if (!projectSlug) {
    const ghRepo = cleanEnv(process.env.APQORA_GH_REPO).replace(/^\/+|\/+$/g, '');
    if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(ghRepo)) {
      projectSlug = `gh/${ghRepo}`;
    }
  }
  projectSlug = projectSlug.replace(/^github\//, 'gh/').replace(/^bitbucket\//, 'bb/');
  if (!SLUG_REGEX.test(projectSlug)) return null;

  const branch = cleanEnv(process.env.APQORA_CIRCLECI_BRANCH) || 'main';
  const definitionId = cleanEnv(process.env.APQORA_CIRCLECI_DEFINITION_ID) || null;
  return { token, projectSlug, branch, definitionId };
}

function cciHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'User-Agent': 'APQORA-Cloud-Builder',
  };
}

function getTokenSigningKey(token: string): string {
  const sessionSecret = cleanEnv(process.env.SESSION_SECRET);
  if (sessionSecret.length >= 16) return sessionSecret;
  return `apqora-cci:${token}`;
}

export function makeSignedCircleToken(jobNumber: number, token: string): string {
  const idPart = String(jobNumber);
  const sig = crypto
    .createHmac('sha256', getTokenSigningKey(token))
    .update(`cci_apk:${idPart}`)
    .digest('base64url')
    .slice(0, 20);
  return `cci_${idPart}_${sig}`;
}

export function parseSignedCircleToken(rawToken: string, cciToken: string): number | null {
  const match = /^cci_(\d{1,20})_([a-zA-Z0-9_-]{20})$/.exec(rawToken);
  if (!match) return null;
  const jobNum = Number(match[1]);
  if (!Number.isSafeInteger(jobNum) || jobNum <= 0) return null;
  const expected = makeSignedCircleToken(jobNum, cciToken);
  const a = Buffer.from(rawToken);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return jobNum;
}

export function makeSignedPipelineRef(pipelineId: string, token: string): string {
  const cleanId = pipelineId.trim().toLowerCase();
  const sig = crypto
    .createHmac('sha256', getTokenSigningKey(token))
    .update(`cci_pipe:${cleanId}`)
    .digest('base64url')
    .slice(0, 20);
  return `prf_${cleanId}_${sig}`;
}

export function parseSignedPipelineRef(rawRef: string, cciToken: string): string | null {
  const match = /^prf_([0-9a-f-]{36})_([a-zA-Z0-9_-]{20})$/i.exec(rawRef.trim());
  if (!match) return null;
  const idPart = match[1].toLowerCase();
  const expected = makeSignedPipelineRef(idPart, cciToken);
  const a = Buffer.from(rawRef.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return idPart;
}

function savePipelineMapping(buildId: string, entry: BuildPipelineMapEntry): void {
  memPipelineMap.set(buildId, entry);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    let disk: Record<string, BuildPipelineMapEntry> = {};
    if (fs.existsSync(PIPELINE_MAP_FILE)) {
      disk = JSON.parse(fs.readFileSync(PIPELINE_MAP_FILE, 'utf8')) as Record<string, BuildPipelineMapEntry>;
    }
    disk[buildId] = entry;
    fs.writeFileSync(PIPELINE_MAP_FILE, JSON.stringify(disk, null, 2), 'utf8');
  } catch {
    // Non-fatal on ephemeral filesystems
  }
}

function loadPipelineMapping(buildId: string): BuildPipelineMapEntry | null {
  const mem = memPipelineMap.get(buildId);
  if (mem) return mem;
  try {
    if (!fs.existsSync(PIPELINE_MAP_FILE)) return null;
    const disk = JSON.parse(fs.readFileSync(PIPELINE_MAP_FILE, 'utf8')) as Record<string, BuildPipelineMapEntry>;
    const entry = disk[buildId];
    if (entry?.pipelineId) {
      memPipelineMap.set(buildId, entry);
      return entry;
    }
  } catch {
    // ignore
  }
  return null;
}

export const CCI_PARAM_CHUNK_SIZE = 500;
export const CCI_PARAM_MAX_CHUNKS = 90;

export function prepareConfigParamsForCircleCi(config: AppConfig): {
  params: Record<string, string>;
  chunkCount: number;
  iconOmitted: boolean;
} {
  let iconOmitted = false;
  const compact: AppConfig = { ...config };
  const encode = (c: AppConfig) =>
    zlib.gzipSync(Buffer.from(JSON.stringify(c), 'utf8'), { level: 9 }).toString('base64');

  let b64 = encode(compact);
  const maxChars = CCI_PARAM_CHUNK_SIZE * CCI_PARAM_MAX_CHUNKS;
  if (b64.length > maxChars) {
    compact.iconDataUrl = null;
    iconOmitted = true;
    b64 = encode(compact);
  }
  if (b64.length > maxChars) {
    throw new Error('App configuration exceeds cloud builder parameter limit.');
  }

  const params: Record<string, string> = {};
  let idx = 0;
  for (let i = 0; i < b64.length; i += CCI_PARAM_CHUNK_SIZE) {
    const key = `c${String(idx).padStart(2, '0')}`;
    params[key] = b64.slice(i, i + CCI_PARAM_CHUNK_SIZE);
    idx += 1;
  }
  return { params, chunkCount: idx, iconOmitted };
}

export function prepareConfigBase64ForCircleCi(config: AppConfig): {
  configB64: string;
  iconOmitted: boolean;
} {
  const { params, chunkCount, iconOmitted } = prepareConfigParamsForCircleCi(config);
  let configB64 = '';
  for (let i = 0; i < chunkCount; i += 1) {
    configB64 += params[`c${String(i).padStart(2, '0')}`] || '';
  }
  return { configB64, iconOmitted };
}

export async function dispatchCircleCiBuild(
  buildId: string,
  config: AppConfig
): Promise<{ pipelineId: string; logs: BuildLogEntry[] }> {
  const cfg = getCircleCiConfig();
  if (!cfg) {
    throw new Error('CircleCI builder is not configured. Set APQORA_CIRCLECI_TOKEN.');
  }

  const { params: configParams, iconOmitted } = prepareConfigParamsForCircleCi(config);
  const logs: BuildLogEntry[] = [
    logNow('info', 'init', `Requested APK build for ${config.packageName} v${config.versionName} (${config.versionCode}).`),
    logNow('info', 'worker', 'Starting fast cloud APK build…'),
  ];
  if (iconOmitted) {
    logs.push(logNow('warn', 'branding', 'Uploaded icon exceeded size limit; using default launcher icon.'));
  }

  const parameters: Record<string, unknown> = {
    run_apk_build: true,
    build_id: buildId,
    ...configParams,
  };

  const useRunEndpoint = Boolean(cfg.definitionId) || cfg.projectSlug.startsWith('circleci/');
  const triggerUrl = useRunEndpoint
    ? `https://circleci.com/api/v2/project/${cfg.projectSlug}/pipeline/run`
    : `https://circleci.com/api/v2/project/${cfg.projectSlug}/pipeline`;

  const body: Record<string, unknown> = useRunEndpoint
    ? {
        ...(cfg.definitionId ? { definition_id: cfg.definitionId } : {}),
        config: { branch: cfg.branch },
        checkout: { branch: cfg.branch },
        parameters,
      }
    : {
        branch: cfg.branch,
        parameters,
      };

  const res = await fetch(triggerUrl, {
    method: 'POST',
    headers: {
      ...cciHeaders(cfg.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 403) {
      throw new Error(
        `Cloud builder dispatch failed (HTTP 403): Permission denied. Make sure APQORA_CIRCLECI_TOKEN is a Personal API Token (not a Project token) with Write or Admin access, and "Block all new work" is off in CircleCI Org/Project Settings -> Advanced.`
      );
    }
    if (res.status === 401) {
      throw new Error(
        `Cloud builder dispatch failed (HTTP 401): Invalid or expired token. Regenerate a Personal API Token with Write/Admin access in CircleCI User Settings -> Personal API Tokens and redeploy.`
      );
    }
    if (res.status === 404) {
      throw new Error(
        `Cloud builder dispatch failed (HTTP 404): Project "${cfg.projectSlug}" not found or not followed. Verify APQORA_CIRCLECI_PROJECT_SLUG and click Set Up Project on branch "${cfg.branch}".`
      );
    }
    const cleanErr = errText.replace(/[A-Za-z0-9+/=]{60,}/g, '[redacted]').slice(0, 220);
    throw new Error(`Cloud builder dispatch failed (HTTP ${res.status}): ${cleanErr}`);
  }

  const json = (await res.json()) as { id?: string; number?: number; created_at?: string };
  if (!json.id) {
    throw new Error('Cloud builder did not return a pipeline ID.');
  }

  savePipelineMapping(buildId, {
    pipelineId: json.id,
    pipelineNumber: json.number,
    createdAt: json.created_at || new Date().toISOString(),
  });

  logs.push(logNow('info', 'queue', 'Build queued. Compiling your Android APK…'));
  return { pipelineId: json.id, logs };
}

const CCI_STEP_PROGRESS: Array<{ match: RegExp; progress: number; label: string }> = [
  { match: /checkout/i, progress: 18, label: 'Preparing build workspace…' },
  { match: /validate build/i, progress: 22, label: 'Validating build configuration…' },
  { match: /prepare build helpers|restore_cache/i, progress: 30, label: 'Preparing build engine…' },
  { match: /ensure android sdk/i, progress: 42, label: 'Loading build tools…' },
  { match: /generate android project/i, progress: 55, label: 'Generating Android project…' },
  { match: /compile and sign apk/i, progress: 78, label: 'Compiling & signing APK…' },
  { match: /save_cache|storing artifact|upload/i, progress: 94, label: 'Finalizing APK package…' },
];

export function computeCircleCiProgress(
  steps: Array<{ name?: string; actions?: Array<{ status?: string }> }>,
  elapsedMs: number
): { progress: number; stageLabel: string } {
  if (steps.length === 0) {
    const secs = Math.max(0, Math.floor(elapsedMs / 1000));
    const est = Math.min(88, 16 + Math.floor(secs * 0.6));
    const label =
      est < 35
        ? 'Preparing build environment…'
        : est < 55
        ? 'Generating Android project…'
        : 'Compiling & signing APK…';
    return { progress: est, stageLabel: label };
  }

  let progress = 15;
  let stageLabel = 'Preparing build environment…';
  for (const s of steps) {
    const name = String(s.name || '');
    const rule = CCI_STEP_PROGRESS.find((r) => r.match.test(name));
    if (!rule) continue;
    const status = s.actions?.[0]?.status || '';
    if (status === 'success' || status === 'running') {
      if (rule.progress >= progress) {
        progress = rule.progress;
        stageLabel = rule.label;
      }
    }
  }
  return { progress: Math.min(97, Math.max(10, progress)), stageLabel };
}

interface ExtractedCciArtifact {
  apkBuffer: Buffer;
  filename: string;
  sha256Checksum: string;
  signerFingerprint: string | null;
  signingMode: 'release' | 'debug';
  metadata: CircleCiArtifactMetadata;
}

const cciArtifactCache = new Map<number, { cachedAt: number; data: ExtractedCciArtifact }>();

export function isCircleCiArtifactHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'circleci.com' ||
    h.endsWith('.circleci.com') ||
    h === 'circle-artifacts.com' ||
    h.endsWith('.circle-artifacts.com')
  );
}

export async function fetchCircleCiArtifact(
  url: string,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  let currentUrl = url;
  for (let hop = 0; hop < 5; hop += 1) {
    const parsed = new URL(currentUrl);
    const includeAuth = isCircleCiArtifactHost(parsed.hostname);
    const res = await fetchImpl(currentUrl, {
      headers: includeAuth ? cciHeaders(token) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return res;
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects while downloading APK artifact.');
}

export function buildCircleCiArtifactsUrl(projectSlug: string, jobNumber: number, apiVersion: 'v2' | 'v1.1' = 'v2'): string {
  return `https://circleci.com/api/${apiVersion}/project/${projectSlug}/${jobNumber}/artifacts`;
}

export async function listCircleCiJobArtifacts(
  projectSlug: string,
  jobNumber: number,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<Array<{ path: string; url: string }>> {
  const v2Res = await fetchImpl(buildCircleCiArtifactsUrl(projectSlug, jobNumber, 'v2'), {
    headers: cciHeaders(token),
  });
  if (v2Res.ok) {
    const json = (await v2Res.json()) as { items?: Array<{ path: string; url: string }> };
    return json.items || [];
  }
  if (v2Res.status === 404) {
    const v1Res = await fetchImpl(buildCircleCiArtifactsUrl(projectSlug, jobNumber, 'v1.1'), {
      headers: cciHeaders(token),
    });
    if (v1Res.ok) {
      const arr = (await v1Res.json()) as Array<{ path: string; url: string }>;
      return Array.isArray(arr) ? arr : [];
    }
    throw new Error(`Failed to list build artifacts (HTTP ${v1Res.status}).`);
  }
  throw new Error(`Failed to list build artifacts (HTTP ${v2Res.status}).`);
}

export async function downloadCircleCiArtifactByJob(
  jobNumber: number,
  cfg?: CircleCiConfig | null
): Promise<ExtractedCciArtifact> {
  const activeCfg = cfg || getCircleCiConfig();
  if (!activeCfg) throw new Error('Cloud builder is not configured on this server.');

  const cached = cciArtifactCache.get(jobNumber);
  if (cached && Date.now() - cached.cachedAt < 10 * 60_000) {
    return cached.data;
  }

  const items = await listCircleCiJobArtifacts(activeCfg.projectSlug, jobNumber, activeCfg.token);
  const apkItem = items.find((i) => i.path.toLowerCase().endsWith('.apk'));
  if (!apkItem) {
    throw new Error('Compiled APK artifact was not found.');
  }

  const apkRes = await fetchCircleCiArtifact(apkItem.url, activeCfg.token);
  if (!apkRes.ok) {
    throw new Error(`Failed to download APK artifact (HTTP ${apkRes.status}).`);
  }
  const apkBuffer = Buffer.from(await apkRes.arrayBuffer());
  const validation = await validateApkBuffer(apkBuffer);
  if (!validation.valid) {
    throw new Error(`Compiled APK failed integrity verification: ${validation.reason || 'invalid APK'}`);
  }

  let metadata: CircleCiArtifactMetadata = {
    buildId: 'unknown',
    appName: 'Android App',
    packageName: 'com.apqora.app',
    versionName: '1.0.0',
    versionCode: 1,
    artifactFilename: path.basename(apkItem.path),
    artifactSizeBytes: apkBuffer.byteLength,
    sha256Checksum: validation.sha256Checksum,
    signingMode: 'debug',
    signerFingerprint: null,
    completedAt: new Date().toISOString(),
  };

  const metaItem = items.find((i) => i.path.endsWith('metadata.json'));
  if (metaItem) {
    try {
      const mRes = await fetchCircleCiArtifact(metaItem.url, activeCfg.token);
      if (mRes.ok) {
        const parsed = (await mRes.json()) as Partial<CircleCiArtifactMetadata>;
        metadata = {
          ...metadata,
          ...parsed,
          artifactFilename: parsed.artifactFilename || path.basename(apkItem.path),
          artifactSizeBytes: apkBuffer.byteLength,
          sha256Checksum: validation.sha256Checksum,
          signingMode: parsed.signingMode === 'release' ? 'release' : 'debug',
        };
      }
    } catch {
      // keep safe defaults
    }
  }

  const extracted: ExtractedCciArtifact = {
    apkBuffer,
    filename: metadata.artifactFilename,
    sha256Checksum: validation.sha256Checksum,
    signerFingerprint: metadata.signerFingerprint,
    signingMode: metadata.signingMode,
    metadata,
  };

  if (cciArtifactCache.size >= 8) {
    const oldest = cciArtifactCache.keys().next().value;
    if (oldest !== undefined) cciArtifactCache.delete(oldest);
  }
  cciArtifactCache.set(jobNumber, { cachedAt: Date.now(), data: extracted });
  return extracted;
}

async function matchesBuildId(
  p: { id: string; created_at: string; trigger_parameters?: Record<string, unknown> },
  buildId: string,
  cfg: CircleCiConfig
): Promise<boolean> {
  if (p.trigger_parameters?.build_id === buildId) return true;

  try {
    const [detailRes, cfgRes] = await Promise.all([
      fetch(`https://circleci.com/api/v2/pipeline/${p.id}`, { headers: cciHeaders(cfg.token) }).catch(() => null),
      fetch(`https://circleci.com/api/v2/pipeline/${p.id}/config`, { headers: cciHeaders(cfg.token) }).catch(() => null),
    ]);
    if (detailRes?.ok) {
      const detail = (await detailRes.json()) as { trigger_parameters?: Record<string, unknown> };
      if (detail.trigger_parameters?.build_id === buildId) return true;
    }
    if (cfgRes?.ok) {
      const cfgJson = (await cfgRes.json()) as { compiled?: string; source?: string };
      if (typeof cfgJson.compiled === 'string' && cfgJson.compiled.includes(buildId)) return true;
    }
  } catch {
    // fall through to artifact check
  }

  try {
    const wfRes = await fetch(`https://circleci.com/api/v2/pipeline/${p.id}/workflow`, {
      headers: cciHeaders(cfg.token),
    });
    if (!wfRes.ok) return false;
    const wfJson = (await wfRes.json()) as { items?: Array<{ id: string; name: string }> };
    const wf = (wfJson.items || []).find((w) => w.name === 'apqora-apk-build');
    if (!wf) return false;
    const jobRes = await fetch(`https://circleci.com/api/v2/workflow/${wf.id}/job`, {
      headers: cciHeaders(cfg.token),
    });
    if (!jobRes.ok) return false;
    const jobJson = (await jobRes.json()) as { items?: Array<{ name?: string; job_number?: number }> };
    const job =
      (jobJson.items || []).find((j) => j.name === 'compile-apk') || jobJson.items?.[0];
    const jobNum = job?.job_number;
    if (!jobNum) return false;
    const items = await listCircleCiJobArtifacts(cfg.projectSlug, jobNum, cfg.token);
    return items.some((a) => a.path.includes(`/${buildId}/`));
  } catch {
    return false;
  }
}

async function resolvePipelineId(buildId: string, cfg: CircleCiConfig): Promise<string | null> {
  const known = loadPipelineMapping(buildId);
  if (known) return known.pipelineId;

  // Cold-start fallback: inspect recent pipelines in parallel
  const listUrl = `https://circleci.com/api/v2/project/${cfg.projectSlug}/pipeline?branch=${encodeURIComponent(cfg.branch)}`;
  const res = await fetch(listUrl, { headers: cciHeaders(cfg.token) });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    items?: Array<{ id: string; created_at: string; trigger_parameters?: Record<string, unknown> }>;
  };

  const candidates = (json.items || []).slice(0, 10);
  const results = await Promise.all(
    candidates.map(async (p) => ((await matchesBuildId(p, buildId, cfg)) ? p : null))
  );
  const matched = results.find(Boolean);
  if (matched) {
    savePipelineMapping(buildId, { pipelineId: matched.id, createdAt: matched.created_at });
    return matched.id;
  }
  return null;
}

export type NormalizedCircleCiJobState = 'queued' | 'building' | 'completed' | 'cancelled' | 'failed';

const CCI_FAILED_STATUSES = new Set([
  'failed',
  'failing',
  'timedout',
  'infrastructure_fail',
  'error',
  'terminated-unknown',
  'unauthorized',
  'not_found',
]);

export function classifyCircleCiJobStatus(rawStatus: string | undefined | null): NormalizedCircleCiJobState {
  const st = String(rawStatus || '').trim().toLowerCase();
  if (st === 'success') return 'completed';
  if (st === 'running') return 'building';
  if (st === 'canceled' || st === 'cancelled') return 'cancelled';
  if (CCI_FAILED_STATUSES.has(st)) return 'failed';
  // Includes: queued, blocked, not_run, not_running, pending, on_hold, created, scheduled, initializing, waiting, retried
  return 'queued';
}

export async function pollCircleCiBuild(
  buildId: string,
  pipelineIdHint?: string | null
): Promise<CircleCiPollResult> {
  const cfg = getCircleCiConfig();
  if (!cfg) {
    return {
      status: 'failed',
      progress: 0,
      stageLabel: 'Build service unavailable',
      logs: [logNow('error', 'worker', 'Cloud build service is not configured.')],
      errorMessage: 'Cloud build service is not configured.',
    };
  }

  const pipelineId = pipelineIdHint || (await resolvePipelineId(buildId, cfg));
  if (!pipelineId) {
    return {
      status: 'queued',
      progress: 8,
      stageLabel: 'Initializing build…',
      logs: [logNow('info', 'queue', 'Initializing build…')],
      errorMessage: null,
    };
  }

  const wfRes = await fetch(`https://circleci.com/api/v2/pipeline/${pipelineId}/workflow`, {
    headers: cciHeaders(cfg.token),
  });
  if (!wfRes.ok) {
    throw new Error(`Unable to check build progress (HTTP ${wfRes.status}).`);
  }
  const wfJson = (await wfRes.json()) as {
    items?: Array<{ id: string; name: string; status: string; created_at: string }>;
  };
  const wf = (wfJson.items || []).find((w) => w.name === 'apqora-apk-build') || (wfJson.items || [])[0];
  if (!wf) {
    return {
      status: 'queued',
      progress: 10,
      stageLabel: 'Preparing build environment…',
      logs: [logNow('info', 'queue', 'Preparing build environment…')],
      errorMessage: null,
    };
  }

  const jobRes = await fetch(`https://circleci.com/api/v2/workflow/${wf.id}/job`, {
    headers: cciHeaders(cfg.token),
  });
  if (!jobRes.ok) {
    throw new Error(`Unable to check build status (HTTP ${jobRes.status}).`);
  }
  const jobJson = (await jobRes.json()) as {
    items?: Array<{ name?: string; job_number?: number; status: string; started_at?: string }>;
  };
  const job =
    (jobJson.items || []).find((j) => j.name === 'compile-apk') || (jobJson.items || [])[0];
  if (!job || !job.job_number) {
    return {
      status: 'queued',
      progress: 12,
      stageLabel: 'Preparing build environment…',
      logs: [logNow('info', 'queue', 'Preparing build environment…')],
      errorMessage: null,
    };
  }

  const st = String(job.status || '').toLowerCase();
  const jobState = classifyCircleCiJobStatus(st);
  if (jobState === 'queued') {
    return {
      status: 'queued',
      progress: 12,
      stageLabel: 'Preparing build environment…',
      logs: [logNow('info', 'queue', 'Preparing build environment…')],
      errorMessage: null,
    };
  }

  if (jobState === 'building') {
    const startedMs = job.started_at ? Date.parse(job.started_at) : Date.now();
    let steps: Array<{ name?: string; actions?: Array<{ status?: string }> }> = [];
    try {
      const v1Res = await fetch(`https://circleci.com/api/v1.1/project/${cfg.projectSlug}/${job.job_number}`, {
        headers: cciHeaders(cfg.token),
      });
      if (v1Res.ok) {
        const v1Json = (await v1Res.json()) as {
          steps?: Array<{ name?: string; actions?: Array<{ status?: string }> }>;
        };
        steps = v1Json.steps || [];
      }
    } catch {
      // fall back to smooth time estimate
    }
    const { progress, stageLabel } = computeCircleCiProgress(steps, Date.now() - startedMs);
    return {
      status: 'building',
      progress,
      stageLabel,
      logs: [logNow('info', 'build', `${stageLabel} (${progress}%)`)],
      errorMessage: null,
    };
  }

  if (jobState === 'cancelled') {
    return {
      status: 'cancelled',
      progress: 0,
      stageLabel: 'Build cancelled',
      logs: [logNow('warn', 'build', 'Build was cancelled.')],
      errorMessage: 'Build was cancelled.',
    };
  }

  if (jobState === 'failed') {
    let reason = `APK compilation failed (status: ${st || 'unknown'}). Please retry the build.`;
    try {
      const v1Res = await fetch(`https://circleci.com/api/v1.1/project/${cfg.projectSlug}/${job.job_number}`, {
        headers: cciHeaders(cfg.token),
      });
      if (v1Res.ok) {
        const v1Json = (await v1Res.json()) as {
          status?: string;
          messages?: Array<{ message?: string }>;
          steps?: Array<{
            name?: string;
            actions?: Array<{ status?: string; exit_code?: number; output_url?: string }>;
          }>;
        };
        const failedStep = (v1Json.steps || []).find((s) =>
          (s.actions || []).some((a) => {
            const ast = String(a.status || '').toLowerCase();
            return ast === 'failed' || ast === 'timedout' || ast === 'infrastructure_fail';
          })
        );
        if (failedStep?.name) {
          const failedAction = (failedStep.actions || []).find((a) => {
            const ast = String(a.status || '').toLowerCase();
            return ast === 'failed' || ast === 'timedout' || ast === 'infrastructure_fail';
          });
          let detail = '';
          if (failedAction?.output_url) {
            try {
              const outRes = await fetch(failedAction.output_url, { redirect: 'follow' });
              if (outRes.ok) {
                const chunks = (await outRes.json()) as Array<{ message?: string }>;
                const rawText = chunks.map((c) => c.message || '').join('');
                // Strip ANSI escape codes, external URLs, and provider names
                const cleaned = rawText
                  .replace(/\x1b\[[0-9;]*m/g, '')
                  .replace(/https?:\/\/\S+/g, '')
                  .replace(/circleci|github/gi, 'builder')
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .slice(-8)
                  .join(' | ');
                if (cleaned) detail = `: ${cleaned.slice(0, 320)}`;
              }
            } catch {
              // ignore output download failures
            }
          }
          const codeHint =
            typeof failedAction?.exit_code === 'number' ? ` (exit ${failedAction.exit_code})` : '';
          reason = `Build failed at "${failedStep.name}"${codeHint}${detail}`;
        } else if (v1Json.messages?.length) {
          const msg = v1Json.messages
            .map((m) => String(m.message || '').trim())
            .filter(Boolean)
            .join(' | ')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/circleci|github/gi, 'builder')
            .slice(0, 260);
          if (msg) reason = `APK compilation failed: ${msg}`;
        }
      }
    } catch {
      // fall back to status message
    }
    return {
      status: 'failed',
      progress: 0,
      stageLabel: 'Build failed',
      logs: [logNow('error', 'build', reason)],
      errorMessage: reason,
    };
  }

  const extracted = await downloadCircleCiArtifactByJob(job.job_number, cfg);
  const safeFilename = path.basename(extracted.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const relativePath = path.join(buildId, safeFilename);
  const destPath = resolveSafeChildPath(ARTIFACTS_DIR, relativePath);
  if (destPath) {
    try {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, extracted.apkBuffer);
    } catch {
      // Ephemeral filesystem still serves via stateless cci_* signed token
    }
  }

  const downloadToken = makeSignedCircleToken(job.job_number, cfg.token);
  const signingLabel = extracted.signingMode === 'release' ? 'release-signed' : 'debug-signed (installable)';

  return {
    status: 'completed',
    progress: 100,
    stageLabel: 'APK ready!',
    logs: [
      logNow('info', 'validation', `Verified genuine ${signingLabel} APK.`),
      logNow('info', 'artifact', `Ready: ${safeFilename} (${extracted.apkBuffer.byteLength} bytes).`),
      logNow('info', 'checksum', `SHA-256: ${extracted.sha256Checksum}`),
    ],
    errorMessage: null,
    artifact: {
      jobNumber: job.job_number,
      downloadToken,
      relativePath,
      filename: safeFilename,
      sizeBytes: extracted.apkBuffer.byteLength,
      sha256Checksum: extracted.sha256Checksum,
      apkVerified: true,
      signerFingerprint: extracted.signerFingerprint,
      signingMode: extracted.signingMode,
      metadata: extracted.metadata,
    },
  };
}
