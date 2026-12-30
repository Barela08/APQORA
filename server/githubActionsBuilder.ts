import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import type { AppConfig, BuildLogEntry } from '../src/lib/types.js';
import { ARTIFACTS_DIR } from './store.js';
import { resolveSafeChildPath } from './security.js';
import { validateApkBuffer } from './apkBuilder.js';

export interface GitHubActionsConfig {
  token: string;
  repo: string; // owner/repo
  owner: string;
  repoName: string;
  workflow: string;
  ref: string;
}

export interface GitHubBuildArtifactMetadata {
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

export interface GitHubRunStatusResult {
  status: 'queued' | 'building' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stageLabel: string;
  ghRunId: number | null;
  ghRunUrl: string | null;
  conclusion: string | null;
  logs: BuildLogEntry[];
  errorMessage: string | null;
  artifact?: {
    artifactId: number;
    downloadToken: string;
    relativePath: string;
    filename: string;
    sizeBytes: number;
    sha256Checksum: string;
    apkVerified: boolean;
    signerFingerprint: string | null;
    signingMode: 'release' | 'debug';
    metadata: GitHubBuildArtifactMetadata;
  };
}

export interface WorkflowJobStep {
  name: string;
  status: string;
  conclusion: string | null;
}

const STEP_PROGRESS: Array<{ match: RegExp; inProgress: number; done: number; label: string }> = [
  { match: /validate build id/i, inProgress: 12, done: 15, label: 'Initializing build…' },
  { match: /checkout/i, inProgress: 16, done: 20, label: 'Preparing build workspace…' },
  { match: /setup node/i, inProgress: 22, done: 26, label: 'Setting up environment…' },
  { match: /setup openjdk/i, inProgress: 28, done: 34, label: 'Setting up compiler…' },
  { match: /setup android sdk/i, inProgress: 36, done: 42, label: 'Loading Android SDK…' },
  { match: /install android sdk/i, inProgress: 44, done: 52, label: 'Loading build tools…' },
  { match: /setup gradle/i, inProgress: 54, done: 60, label: 'Preparing build engine…' },
  { match: /install minimal/i, inProgress: 62, done: 66, label: 'Installing build helpers…' },
  { match: /generate kotlin/i, inProgress: 68, done: 72, label: 'Generating Android project…' },
  { match: /compile android apk/i, inProgress: 82, done: 92, label: 'Compiling & signing APK…' },
  { match: /upload compiled apk/i, inProgress: 95, done: 98, label: 'Finalizing APK package…' },
];

export function computeProgressFromSteps(steps: WorkflowJobStep[]): {
  progress: number;
  stageLabel: string;
} {
  let progress = 12;
  let stageLabel = 'Preparing build environment…';

  for (const step of steps) {
    const rule = STEP_PROGRESS.find((r) => r.match.test(step.name));
    if (!rule) continue;
    if (step.status === 'completed' && step.conclusion === 'success') {
      if (rule.done > progress) {
        progress = rule.done;
        stageLabel = rule.label;
      }
    } else if (step.status === 'in_progress') {
      progress = Math.max(progress, rule.inProgress);
      stageLabel = rule.label;
      break;
    }
  }

  return { progress: Math.min(98, Math.max(5, progress)), stageLabel };
}

function logNow(level: BuildLogEntry['level'], stage: string, message: string): BuildLogEntry {
  return { timestamp: new Date().toISOString(), level, stage, message };
}

const REPO_REGEX = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
const WORKFLOW_REGEX = /^[a-zA-Z0-9_.-]+\.(ya?ml)$/;

export function getGitHubActionsConfig(): GitHubActionsConfig | null {
  const token = (process.env.APQORA_GH_TOKEN || '').trim().replace(/^["']|["']$/g, '').trim();
  const repo = (process.env.APQORA_GH_REPO || '').trim().replace(/^["']|["']$/g, '').trim();
  if (!token || !REPO_REGEX.test(repo)) return null;
  const [owner, repoName] = repo.split('/');
  const workflowRaw = (process.env.APQORA_GH_WORKFLOW || 'build-apk.yml').trim();
  const workflow = WORKFLOW_REGEX.test(workflowRaw) ? workflowRaw : 'build-apk.yml';
  const ref = (process.env.APQORA_GH_REF || 'main').trim() || 'main';
  return { token, repo, owner, repoName, workflow, ref };
}

function getTokenSigningKey(ghToken: string): string {
  const sessionSecret = (process.env.SESSION_SECRET || '').trim();
  if (sessionSecret.length >= 16) return sessionSecret;
  return `apqora-gh:${ghToken}`;
}

/**
 * Stateless HMAC-signed download token pointing to a verified GitHub Actions APK artifact.
 * Survives Vercel serverless cold starts where /tmp is ephemeral.
 */
export function makeSignedGhToken(artifactId: number, ghToken: string): string {
  const idPart = String(artifactId);
  const sig = crypto
    .createHmac('sha256', getTokenSigningKey(ghToken))
    .update(`gh_apk:${idPart}`)
    .digest('base64url')
    .slice(0, 20);
  return `gh_${idPart}_${sig}`;
}

export function parseSignedGhToken(token: string, ghToken: string): number | null {
  const match = /^gh_(\d{1,20})_([a-zA-Z0-9_-]{20})$/.exec(token);
  if (!match) return null;
  const idNum = Number(match[1]);
  if (!Number.isSafeInteger(idNum) || idNum <= 0) return null;
  const expected = makeSignedGhToken(idNum, ghToken);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return idNum;
}

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'APQORA-Cloud-Builder',
  };
}

/**
 * Serializes AppConfig safely under GitHub Actions workflow_dispatch payload limits (~65 KB).
 * Keeps small PNG icons inline; strips oversized icons so dispatch never fails.
 */
export function prepareConfigForDispatch(config: AppConfig): {
  configJson: string;
  iconOmitted: boolean;
} {
  let iconOmitted = false;
  const compact: AppConfig = { ...config };
  const fullJson = JSON.stringify(compact);
  if (fullJson.length > 52_000) {
    compact.iconDataUrl = null;
    iconOmitted = true;
  }
  const finalJson = JSON.stringify(compact);
  if (finalJson.length > 60_000) {
    throw new Error('App configuration payload exceeds GitHub Actions dispatch limit (60 KB).');
  }
  return { configJson: finalJson, iconOmitted };
}

export async function dispatchGitHubActionsBuild(
  buildId: string,
  config: AppConfig
): Promise<{
  ghRepo: string;
  ghWorkflow: string;
  ghRef: string;
  logs: BuildLogEntry[];
}> {
  const cfg = getGitHubActionsConfig();
  if (!cfg) {
    throw new Error(
      'GitHub Actions builder is not configured. Set APQORA_GH_TOKEN and APQORA_GH_REPO.'
    );
  }

  const { configJson, iconOmitted } = prepareConfigForDispatch(config);
  const logs: BuildLogEntry[] = [
    logNow('info', 'init', `Requested APK build for ${config.packageName} v${config.versionName} (${config.versionCode}).`),
    logNow('info', 'worker', 'Starting cloud APK build…'),
  ];
  if (iconOmitted) {
    logs.push(
      logNow(
        'warn',
        'branding',
        'Uploaded PNG icon exceeded inline size limit; build will use the default launcher icon.'
      )
    );
  }

  const dispatchUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repoName)}/actions/workflows/${encodeURIComponent(cfg.workflow)}/dispatches`;
  const res = await fetch(dispatchUrl, {
    method: 'POST',
    headers: {
      ...ghHeaders(cfg.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ref: cfg.ref,
      inputs: {
        build_id: buildId,
        config_json: configJson,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 403) {
      throw new Error(
        `GitHub Actions dispatch failed (HTTP 403): ${errText.slice(0, 220)}. Use a Classic GitHub Personal Access Token (ghp_...) with "repo" and "workflow" scopes in APQORA_GH_TOKEN (fine-grained tokens often return 403 on workflow_dispatch), then redeploy.`
      );
    }
    throw new Error(`GitHub Actions dispatch failed (HTTP ${res.status}): ${errText.slice(0, 260)}`);
  }

  logs.push(
    logNow(
      'info',
      'queue',
      'Build queued. Compiling your Android APK…'
    )
  );

  return {
    ghRepo: cfg.repo,
    ghWorkflow: cfg.workflow,
    ghRef: cfg.ref,
    logs,
  };
}

interface ExtractedArtifactResult {
  apkBuffer: Buffer;
  filename: string;
  sha256Checksum: string;
  signerFingerprint: string | null;
  signingMode: 'release' | 'debug';
  metadata: GitHubBuildArtifactMetadata;
}

const artifactCache = new Map<number, { cachedAt: number; data: ExtractedArtifactResult }>();

export async function downloadAndExtractGhArtifact(
  artifactId: number,
  cfg?: GitHubActionsConfig | null
): Promise<ExtractedArtifactResult> {
  const activeCfg = cfg || getGitHubActionsConfig();
  if (!activeCfg) {
    throw new Error('GitHub Actions builder is not configured on this server.');
  }

  const cached = artifactCache.get(artifactId);
  if (cached && Date.now() - cached.cachedAt < 10 * 60_000) {
    return cached.data;
  }

  const zipUrl = `https://api.github.com/repos/${encodeURIComponent(activeCfg.owner)}/${encodeURIComponent(activeCfg.repoName)}/actions/artifacts/${artifactId}/zip`;
  const res = await fetch(zipUrl, {
    headers: ghHeaders(activeCfg.token),
    redirect: 'follow',
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Failed to fetch APK artifact from GitHub Actions (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }

  const zipBuf = Buffer.from(await res.arrayBuffer());
  const zip = await JSZip.loadAsync(zipBuf);
  const apkEntryName = Object.keys(zip.files).find((n) => n.toLowerCase().endsWith('.apk') && !zip.files[n].dir);
  if (!apkEntryName) {
    throw new Error('GitHub Actions artifact ZIP does not contain a compiled .apk file.');
  }

  const apkBuffer = await zip.files[apkEntryName].async('nodebuffer');
  const validation = await validateApkBuffer(apkBuffer);
  if (!validation.valid) {
    throw new Error(`Compiled APK failed integrity verification: ${validation.reason || 'invalid APK'}`);
  }

  let metadata: GitHubBuildArtifactMetadata = {
    buildId: 'unknown',
    appName: 'Android App',
    packageName: 'com.apqora.app',
    versionName: '1.0.0',
    versionCode: 1,
    artifactFilename: path.basename(apkEntryName),
    artifactSizeBytes: apkBuffer.byteLength,
    sha256Checksum: validation.sha256Checksum,
    signingMode: 'debug',
    signerFingerprint: null,
    completedAt: new Date().toISOString(),
  };

  const metaEntryName = Object.keys(zip.files).find((n) => n.endsWith('metadata.json') && !zip.files[n].dir);
  if (metaEntryName) {
    try {
      const rawMeta = await zip.files[metaEntryName].async('string');
      const parsed = JSON.parse(rawMeta) as Partial<GitHubBuildArtifactMetadata>;
      metadata = {
        ...metadata,
        ...parsed,
        artifactFilename: parsed.artifactFilename || path.basename(apkEntryName),
        artifactSizeBytes: apkBuffer.byteLength,
        sha256Checksum: validation.sha256Checksum,
        signingMode: parsed.signingMode === 'release' ? 'release' : 'debug',
      };
    } catch {
      // keep safe defaults
    }
  }

  const extracted: ExtractedArtifactResult = {
    apkBuffer,
    filename: metadata.artifactFilename,
    sha256Checksum: validation.sha256Checksum,
    signerFingerprint: metadata.signerFingerprint,
    signingMode: metadata.signingMode,
    metadata,
  };

  // Cap cache size to prevent unbounded memory growth
  if (artifactCache.size >= 8) {
    const oldestKey = artifactCache.keys().next().value;
    if (oldestKey !== undefined) artifactCache.delete(oldestKey);
  }
  artifactCache.set(artifactId, { cachedAt: Date.now(), data: extracted });

  return extracted;
}

export async function pollGitHubActionsBuild(buildId: string): Promise<GitHubRunStatusResult> {
  const cfg = getGitHubActionsConfig();
  if (!cfg) {
    return {
      status: 'failed',
      progress: 0,
      stageLabel: 'Build service unavailable',
      ghRunId: null,
      ghRunUrl: null,
      conclusion: null,
      logs: [logNow('error', 'worker', 'Cloud build service is not configured on this server.')],
      errorMessage: 'Cloud build service is not configured on this server.',
    };
  }

  const runsUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repoName)}/actions/workflows/${encodeURIComponent(cfg.workflow)}/runs?event=workflow_dispatch&per_page=25`;
  const runsRes = await fetch(runsUrl, { headers: ghHeaders(cfg.token) });
  if (!runsRes.ok) {
    const errText = await runsRes.text().catch(() => '');
    throw new Error(`Failed to query build status (HTTP ${runsRes.status}): ${errText.slice(0, 160)}`);
  }

  const runsData = (await runsRes.json()) as {
    workflow_runs?: Array<{
      id: number;
      name?: string;
      display_title?: string;
      status: string;
      conclusion: string | null;
      html_url: string;
      created_at: string;
      updated_at: string;
    }>;
  };

  const run = (runsData.workflow_runs || []).find(
    (r) =>
      String(r.display_title || '').includes(buildId) ||
      String(r.name || '').includes(buildId)
  );

  if (!run) {
    return {
      status: 'queued',
      progress: 5,
      stageLabel: 'Initializing build…',
      ghRunId: null,
      ghRunUrl: null,
      conclusion: null,
      logs: [logNow('info', 'queue', 'Initializing build…')],
      errorMessage: null,
    };
  }

  if (run.status === 'queued' || run.status === 'waiting' || run.status === 'pending' || run.status === 'requested') {
    return {
      status: 'queued',
      progress: 10,
      stageLabel: 'Preparing build environment…',
      ghRunId: run.id,
      ghRunUrl: run.html_url,
      conclusion: null,
      logs: [logNow('info', 'queue', 'Preparing build environment…')],
      errorMessage: null,
    };
  }

  if (run.status === 'in_progress') {
    let progress = 25;
    let stageLabel = 'Building your APK…';
    try {
      const jobsUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repoName)}/actions/runs/${run.id}/jobs`;
      const jobsRes = await fetch(jobsUrl, { headers: ghHeaders(cfg.token) });
      if (jobsRes.ok) {
        const jobsJson = (await jobsRes.json()) as {
          jobs?: Array<{ steps?: WorkflowJobStep[] }>;
        };
        const steps = jobsJson.jobs?.[0]?.steps || [];
        if (steps.length > 0) {
          const computed = computeProgressFromSteps(steps);
          progress = computed.progress;
          stageLabel = computed.stageLabel;
        }
      }
    } catch {
      // keep safe default progress
    }

    return {
      status: 'building',
      progress,
      stageLabel,
      ghRunId: run.id,
      ghRunUrl: run.html_url,
      conclusion: null,
      logs: [logNow('info', 'build', `${stageLabel} (${progress}%)`)],
      errorMessage: null,
    };
  }

  if (run.conclusion === 'cancelled') {
    return {
      status: 'cancelled',
      progress: 0,
      stageLabel: 'Build cancelled',
      ghRunId: run.id,
      ghRunUrl: run.html_url,
      conclusion: run.conclusion,
      logs: [logNow('warn', 'build', 'Build was cancelled.')],
      errorMessage: 'Build was cancelled.',
    };
  }

  if (run.conclusion !== 'success') {
    return {
      status: 'failed',
      progress: 0,
      stageLabel: 'Build failed',
      ghRunId: run.id,
      ghRunUrl: run.html_url,
      conclusion: run.conclusion,
      logs: [logNow('error', 'build', 'APK compilation failed. Please try again.')],
      errorMessage: 'APK compilation failed. Please retry the build.',
    };
  }

  // Run succeeded — fetch compiled APK artifact
  const artifactsUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repoName)}/actions/runs/${run.id}/artifacts`;
  const artRes = await fetch(artifactsUrl, { headers: ghHeaders(cfg.token) });
  if (!artRes.ok) {
    throw new Error(`Failed to fetch build artifacts (HTTP ${artRes.status}).`);
  }
  const artJson = (await artRes.json()) as {
    artifacts?: Array<{ id: number; name: string; expired: boolean; size_in_bytes: number }>;
  };
  const targetArtifact = (artJson.artifacts || []).find(
    (a) => a.name === `apqora-apk-${buildId}` && !a.expired
  );
  if (!targetArtifact) {
    return {
      status: 'failed',
      progress: 0,
      stageLabel: 'Artifact unavailable',
      ghRunId: run.id,
      ghRunUrl: run.html_url,
      conclusion: 'success',
      logs: [logNow('error', 'artifact', 'Compiled APK artifact was missing or expired.')],
      errorMessage: 'Compiled APK artifact is missing or expired.',
    };
  }

  const extracted = await downloadAndExtractGhArtifact(targetArtifact.id, cfg);
  const safeFilename = path.basename(extracted.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const relativePath = path.join(buildId, safeFilename);
  const destPath = resolveSafeChildPath(ARTIFACTS_DIR, relativePath);
  if (destPath) {
    try {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, extracted.apkBuffer);
    } catch {
      // Ephemeral / read-only filesystem still serves directly via signed gh_* token
    }
  }

  const downloadToken = makeSignedGhToken(targetArtifact.id, cfg.token);
  const signingLabel = extracted.signingMode === 'release' ? 'release-signed' : 'debug-signed (installable)';

  return {
    status: 'completed',
    progress: 100,
    stageLabel: 'APK ready!',
    ghRunId: run.id,
    ghRunUrl: run.html_url,
    conclusion: 'success',
    logs: [
      logNow('info', 'validation', `Verified genuine ${signingLabel} APK.`),
      logNow('info', 'artifact', `Ready: ${safeFilename} (${extracted.apkBuffer.byteLength} bytes).`),
      logNow('info', 'checksum', `SHA-256: ${extracted.sha256Checksum}`),
    ],
    errorMessage: null,
    artifact: {
      artifactId: targetArtifact.id,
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
