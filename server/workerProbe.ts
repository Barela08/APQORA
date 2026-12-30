import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type { EnvironmentProbeResult, IntegrationStatus } from '../src/lib/types.js';
import { getCircleCiConfig } from './circleciBuilder.js';
import { getFirebaseProjectId } from './firebaseAuth.js';
import { getGitHubActionsConfig } from './githubActionsBuilder.js';
import { getPublicSmtpStatus } from './mailer.js';
import { ARTIFACTS_DIR } from './store.js';

const execFileAsync = promisify(execFile);

async function probeBinary(
  binary: string,
  args: string[] = ['--version']
): Promise<{ found: boolean; detail: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, { timeout: 3000 });
    const firstLine =
      `${stdout || stderr}`
        .split('\n')
        .map((s) => s.trim())
        .find(Boolean) || 'Detected';
    return { found: true, detail: firstLine.slice(0, 120) };
  } catch {
    return { found: false, detail: `${binary} not found on PATH` };
  }
}

function measureArtifactStorage(): { fileCount: number; totalBytes: number } {
  const dir = ARTIFACTS_DIR;
  if (!fs.existsSync(dir)) return { fileCount: 0, totalBytes: 0 };
  let fileCount = 0;
  let totalBytes = 0;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) {
        fileCount += 1;
        totalBytes += fs.statSync(path.join(dir, entry.name)).size;
      }
    }
  } catch {
    // ignore read errors
  }
  return { fileCount, totalBytes };
}

export async function probeEnvironment(): Promise<EnvironmentProbeResult> {
  const [java, gradle, keytool, apksigner] = await Promise.all([
    probeBinary('java', ['-version']),
    probeBinary('gradle', ['-v']),
    probeBinary('keytool', ['-help']),
    probeBinary('apksigner', ['--version']),
  ]);

  const androidSdkPath = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || '';
  const hasAndroidSdk = Boolean(androidSdkPath && fs.existsSync(androidSdkPath));
  const keystorePath = process.env.APQORA_KEYSTORE_PATH || '';
  const hasKeystore = Boolean(
    keystorePath &&
      fs.existsSync(keystorePath) &&
      process.env.APQORA_KEYSTORE_PASSWORD &&
      process.env.APQORA_KEY_ALIAS
  );

  const canCompileRealApk = java.found && gradle.found && hasAndroidSdk;
  const canSignReleaseApk = canCompileRealApk && hasKeystore && (keytool.found || apksigner.found);

  const externalWorkerUrl = (process.env.APQORA_BUILD_WORKER_URL || '').trim();
  const isHttpWorker = Boolean(externalWorkerUrl && /^https?:\/\//.test(externalWorkerUrl));
  let workerPointsToSelf = false;
  if (isHttpWorker) {
    try {
      const workerHost = new URL(externalWorkerUrl).hostname.toLowerCase();
      const selfHosts = new Set(
        [
          process.env.APP_URL,
          process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
          process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
            : '',
        ]
          .filter(Boolean)
          .map((raw) => {
            try {
              return new URL(String(raw)).hostname.toLowerCase();
            } catch {
              return '';
            }
          })
          .filter(Boolean)
      );
      workerPointsToSelf = selfHosts.has(workerHost);
    } catch {
      workerPointsToSelf = false;
    }
  }
  const cciConfig = getCircleCiConfig();
  const circleCiConfigured = Boolean(cciConfig);
  const ghConfig = getGitHubActionsConfig();
  const githubActionsConfigured = Boolean(ghConfig);
  const externalWorkerConfigured =
    (isHttpWorker && !workerPointsToSelf) || circleCiConfigured || githubActionsConfigured;
  const apkBuildReady = (canCompileRealApk && canSignReleaseApk) || externalWorkerConfigured;

  const projectId = getFirebaseProjectId();
  let hasOAuthClient = false;
  let hasFirestoreDbId = false;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        oAuthClientId?: string;
        firestoreDatabaseId?: string;
      };
      hasOAuthClient = Boolean(cfg.oAuthClientId);
      hasFirestoreDbId = Boolean(cfg.firestoreDatabaseId);
    }
  } catch {
    // ignore
  }

  const storage = measureArtifactStorage();
  const smtp = getPublicSmtpStatus();

  const integrations: IntegrationStatus[] = [
    {
      id: 'firebase_core',
      name: 'Firebase Auth & Cloud Firestore',
      category: 'database',
      configured: Boolean(projectId && hasFirestoreDbId),
      detail: projectId
        ? `Connected to Firebase project ${projectId} with deployed Firestore Security Rules.`
        : 'Firebase project configuration is missing.',
      requiredEnvVars: ['FIREBASE_PROJECT_ID'],
      setupSteps: [
        'Keep firebase-applet-config.json in sync with your Firebase project.',
        'Review and audit firestore.rules before broad production launch.',
      ],
    },
    {
      id: 'google_oauth',
      name: 'Google Sign-In (Firebase OAuth)',
      category: 'auth',
      configured: hasOAuthClient,
      detail: hasOAuthClient
        ? 'Google OAuth Client ID is provisioned in Firebase Authentication.'
        : 'Google OAuth Client ID is missing from Firebase configuration.',
      requiredEnvVars: [],
      setupSteps: [
        'Ensure Google Sign-In provider is enabled under Firebase Console > Authentication > Sign-in method.',
        'Add your production Vercel / custom domain to Authorized Domains in Firebase Authentication.',
      ],
    },
    {
      id: 'circleci_builder',
      name: 'CircleCI Fast Cloud APK Builder (Free, Instant Start)',
      category: 'build_worker',
      configured: circleCiConfigured,
      detail: cciConfig
        ? `Configured on ${cciConfig.projectSlug} (${cciConfig.branch}). Uses prebuilt Android SDK image for ~2–3 min builds.`
        : 'Not configured. Set APQORA_CIRCLECI_TOKEN (and optionally APQORA_CIRCLECI_PROJECT_SLUG) for fast free APK builds without credit card.',
      requiredEnvVars: ['APQORA_CIRCLECI_TOKEN'],
      setupSteps: [
        'Sign in to CircleCI with GitHub (free, no credit card) and follow Barela08/APQORA.',
        'Create a Personal API Token in CircleCI User Settings.',
        'Set APQORA_CIRCLECI_TOKEN (and APQORA_CIRCLECI_PROJECT_SLUG=gh/Barela08/APQORA) on Vercel and redeploy.',
        'Optional: add APQORA_KEYSTORE_BASE64, APQORA_KEYSTORE_PASSWORD, APQORA_KEY_ALIAS, APQORA_KEY_PASSWORD in CircleCI Project Environment Variables for release signing.',
      ],
    },
    {
      id: 'github_actions_builder',
      name: 'GitHub Actions Cloud APK Builder (Free, No Server)',
      category: 'build_worker',
      configured: githubActionsConfigured,
      detail: ghConfig
        ? `Configured on ${ghConfig.repo} (${ghConfig.workflow} @ ${ghConfig.ref}). APKs compile asynchronously on Ubuntu runners.`
        : 'Not configured. Set APQORA_GH_TOKEN and APQORA_GH_REPO to compile installable APKs for free without running a separate server.',
      requiredEnvVars: ['APQORA_GH_TOKEN', 'APQORA_GH_REPO'],
      setupSteps: [
        'Ensure .github/workflows/build-apk.yml is pushed to your GitHub repository.',
        'Create a Classic GitHub Personal Access Token (ghp_...) with repo and workflow scopes (fine-grained tokens often return 403 on workflow_dispatch).',
        'Set APQORA_GH_TOKEN and APQORA_GH_REPO (e.g. Barela08/APQORA) on your Vercel / backend environment variables.',
        'Optional: add APQORA_KEYSTORE_BASE64, APQORA_KEYSTORE_PASSWORD, APQORA_KEY_ALIAS, APQORA_KEY_PASSWORD as GitHub Actions Secrets for Play Store release signing.',
      ],
    },
    {
      id: 'external_build_worker',
      name: 'External Docker Build Worker (Optional)',
      category: 'build_worker',
      configured: isHttpWorker && !workerPointsToSelf,
      detail: workerPointsToSelf
        ? `Misconfigured: APQORA_BUILD_WORKER_URL (${externalWorkerUrl}) points to this web app itself. Deploy /worker/Dockerfile on a separate Linux host (Cloud Run, Railway, Fly.io, or VPS) with Android SDK & Gradle.`
        : isHttpWorker
        ? `Configured at ${externalWorkerUrl}. Real APK builds are dispatched over HTTP.`
        : 'APQORA_BUILD_WORKER_URL is not configured. Optional if GitHub Actions Cloud Builder is active.',
      requiredEnvVars: ['APQORA_BUILD_WORKER_URL', 'APQORA_BUILD_WORKER_SECRET'],
      setupSteps: [
        'Build and run /worker/Dockerfile on a Linux host with 2GB+ RAM (Cloud Run, Railway, Fly.io, or VPS).',
        'Mount your release keystore inside the worker container via secret env vars.',
        'Set APQORA_BUILD_WORKER_URL and APQORA_BUILD_WORKER_SECRET on this backend.',
      ],
    },
    {
      id: 'android_sdk',
      name: 'Local Android SDK & Gradle Toolchain',
      category: 'build_worker',
      configured: canCompileRealApk,
      detail: canCompileRealApk
        ? `Ready (${java.detail}, SDK at ${androidSdkPath})`
        : `Unavailable on this host (Java: ${java.found ? 'ok' : 'missing'}, Gradle: ${gradle.found ? 'ok' : 'missing'}, ANDROID_SDK_ROOT: ${hasAndroidSdk ? 'ok' : 'unset'}). Signed APK builds require a configured worker or GitHub Actions.`,
      requiredEnvVars: ['ANDROID_HOME', 'ANDROID_SDK_ROOT'],
      setupSteps: [
        'Deploy an isolated Linux build worker with OpenJDK 17, Gradle 8.7+, and Android SDK Build-Tools 34.',
        'Set ANDROID_SDK_ROOT pointing to the SDK installation directory.',
      ],
    },
    {
      id: 'apk_signing',
      name: 'Android Release Keystore Signing',
      category: 'signing',
      configured: hasKeystore || externalWorkerConfigured,
      detail: hasKeystore
        ? `Local keystore detected (alias: ${process.env.APQORA_KEY_ALIAS}).`
        : githubActionsConfigured
        ? 'Signing is handled in GitHub Actions (release-signed if APQORA_KEYSTORE_BASE64 secrets are set; otherwise installable debug-signed).'
        : externalWorkerConfigured
        ? 'Signing is delegated to the configured external Android build worker.'
        : 'Release keystore credentials are not configured. Signed APK output requires a real JKS/PKCS12 keystore.',
      requiredEnvVars: [
        'APQORA_KEYSTORE_PATH',
        'APQORA_KEYSTORE_PASSWORD',
        'APQORA_KEY_ALIAS',
        'APQORA_KEY_PASSWORD',
      ],
      setupSteps: [
        'Generate a release keystore: keytool -genkey -v -keystore apqora-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias apqora',
        'Mount the keystore securely inside your isolated build worker (never commit to Git).',
        'Configure APQORA_KEYSTORE_* variables as encrypted server secrets.',
      ],
    },
    {
      id: 'fcm_push',
      name: 'Firebase Cloud Messaging (Push)',
      category: 'push',
      configured: Boolean(process.env.FCM_SERVER_KEY),
      detail: process.env.FCM_SERVER_KEY
        ? 'FCM server credentials configured.'
        : 'FCM server key not configured. Generated projects include ApqoraMessagingService.kt ready for google-services.json.',
      requiredEnvVars: ['FCM_SERVER_KEY'],
      setupSteps: [
        'Enable Firebase Cloud Messaging in your Firebase Console.',
        'Drop google-services.json into app/ before compiling the APK.',
        'Set FCM_SERVER_KEY on your backend notification service.',
      ],
    },
    {
      id: 'smtp_email',
      name: 'Outbound SMTP Mail Server',
      category: 'email',
      configured: smtp.configured,
      detail: smtp.configured
        ? `Active (${smtp.host}:${smtp.port}, source: ${smtp.source === 'admin_panel' ? 'Admin Panel' : 'Environment'}).`
        : 'SMTP server is not configured. Configure it in Admin → Mail & SMTP or backend env vars.',
      requiredEnvVars: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'],
      setupSteps: [
        'Open Admin → Mail & SMTP to configure SMTP host, port, credentials, and sender address.',
        'Or set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM on the Node backend (server.ts).',
      ],
    },
    {
      id: 'security_config',
      name: 'Private APK Storage & Public Download API',
      category: 'security',
      configured: Boolean(process.env.PRIVATE_STORAGE_BUCKET) || true,
      detail: process.env.PRIVATE_STORAGE_BUCKET
        ? `Private object storage configured: ${process.env.PRIVATE_STORAGE_BUCKET}. Public download tokens serve verified APKs without login.`
        : `Local private artifact store active (${storage.fileCount} file(s)). Public /download/:token links work without login and support admin revocation.`,
      requiredEnvVars: ['PRIVATE_STORAGE_BUCKET'],
      setupSteps: [
        'For multi-instance Vercel + worker deployments, set PRIVATE_STORAGE_BUCKET (S3 / GCS / R2 / Firebase Storage).',
      ],
    },
  ];

  return {
    checkedAt: new Date().toISOString(),
    nodeVersion: process.version,
    platform: `${process.platform} (${process.arch})`,
    canCompileRealApk,
    canSignReleaseApk,
    externalWorkerConfigured,
    apkBuildReady,
    artifactStorageCount: storage.fileCount,
    artifactStorageBytes: storage.totalBytes,
    integrations,
  };
}
