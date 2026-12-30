import { execFile } from 'child_process';
import fs from 'fs';
import { promisify } from 'util';
import type { EnvironmentProbeResult, IntegrationStatus } from '../src/lib/types';

const execFileAsync = promisify(execFile);

async function probeBinary(binary: string, args: string[] = ['--version']): Promise<{ found: boolean; detail: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, { timeout: 3000 });
    const firstLine = `${stdout || stderr}`.split('\n').map((s) => s.trim()).find(Boolean) || 'Detected';
    return { found: true, detail: firstLine.slice(0, 120) };
  } catch {
    return { found: false, detail: `${binary} not found on PATH` };
  }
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

  const integrations: IntegrationStatus[] = [
    {
      id: 'android_sdk',
      name: 'Android SDK & Gradle Build Worker',
      category: 'build_worker',
      configured: canCompileRealApk,
      detail: canCompileRealApk
        ? `Ready (${java.detail}, SDK at ${androidSdkPath})`
        : `Unavailable on this host (Java: ${java.found ? 'ok' : 'missing'}, Gradle: ${gradle.found ? 'ok' : 'missing'}, ANDROID_SDK_ROOT: ${hasAndroidSdk ? 'ok' : 'unset'}). Generating real Kotlin/Gradle project ZIP archives instead.`,
      requiredEnvVars: ['ANDROID_HOME', 'ANDROID_SDK_ROOT'],
      setupSteps: [
        'Deploy the APQORA build worker container on a dedicated Linux host with OpenJDK 17, Gradle 8.7+, and Android SDK Build-Tools 34.0.0.',
        'Export ANDROID_SDK_ROOT pointing to the SDK installation directory.',
        'Alternatively, commit the generated ZIP project to GitHub and run the included .github/workflows/build-apk.yml workflow.',
      ],
    },
    {
      id: 'apk_signing',
      name: 'Android Release Keystore Signing',
      category: 'signing',
      configured: hasKeystore,
      detail: hasKeystore
        ? `Keystore detected at configured path (alias: ${process.env.APQORA_KEY_ALIAS}).`
        : 'Release keystore credentials are not configured. Signed APK generation requires a real JKS/PKCS12 keystore.',
      requiredEnvVars: ['APQORA_KEYSTORE_PATH', 'APQORA_KEYSTORE_PASSWORD', 'APQORA_KEY_ALIAS', 'APQORA_KEY_PASSWORD'],
      setupSteps: [
        'Generate a release keystore using: keytool -genkey -v -keystore apqora-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias apqora',
        'Mount the keystore securely inside your isolated build worker (never commit it to Git or expose it to frontend code).',
        'Set APQORA_KEYSTORE_PATH, APQORA_KEYSTORE_PASSWORD, APQORA_KEY_ALIAS, and APQORA_KEY_PASSWORD in server environment secrets.',
      ],
    },
    {
      id: 'firebase',
      name: 'Firebase Auth & Cloud Firestore',
      category: 'database',
      configured: Boolean(process.env.FIREBASE_PROJECT_ID),
      detail: process.env.FIREBASE_PROJECT_ID
        ? `Project ID set: ${process.env.FIREBASE_PROJECT_ID}`
        : 'Firebase setup was declined/unconfigured. APQORA is currently using server-side local JSON persistence (data/apqora-store.json) and scrypt-hashed bearer sessions.',
      requiredEnvVars: ['FIREBASE_PROJECT_ID'],
      setupSteps: [
        'Create or select a Firebase project if you want managed Auth, Firestore, and Storage across multiple regions.',
        'Configure Firebase Authentication (Google / Email) and Firestore Security Rules.',
        'Set FIREBASE_PROJECT_ID and server credentials on the backend host.',
      ],
    },
    {
      id: 'fcm_push',
      name: 'Firebase Cloud Messaging (Push)',
      category: 'push',
      configured: Boolean(process.env.FCM_SERVER_KEY),
      detail: process.env.FCM_SERVER_KEY
        ? 'FCM server credentials configured.'
        : 'FCM is not configured. Generated Android apps include ApqoraMessagingService.kt ready to connect once google-services.json is supplied.',
      requiredEnvVars: ['FCM_SERVER_KEY'],
      setupSteps: [
        'Enable Firebase Cloud Messaging in your Firebase Console.',
        'Add google-services.json to the generated Android project app/ directory before Gradle compilation.',
        'Provide your FCM service account key on the backend notification dispatcher.',
      ],
    },
    {
      id: 'payments',
      name: 'Payment Provider Verification',
      category: 'payments',
      configured: Boolean(process.env.PAYMENT_PROVIDER_SECRET),
      detail: process.env.PAYMENT_PROVIDER_SECRET
        ? 'Payment provider secret configured.'
        : 'No payment provider is connected. Plan upgrade requests are recorded as pending_verification and require manual admin approval or webhook confirmation.',
      requiredEnvVars: ['PAYMENT_PROVIDER_SECRET'],
      setupSteps: [
        'Configure a payment processor (e.g., Stripe or Razorpay) and verify webhook signatures server-side.',
        'Store the secret key in PAYMENT_PROVIDER_SECRET inside server secrets.',
        'Never mark subscriptions as paid without verified webhook confirmation.',
      ],
    },
    {
      id: 'smtp_email',
      name: 'Transactional Email (SMTP)',
      category: 'email',
      configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD),
      detail: process.env.SMTP_HOST
        ? `SMTP host configured: ${process.env.SMTP_HOST}`
        : 'SMTP email delivery is not configured. Account notifications appear in the dashboard inbox; password reset tokens are logged server-side only.',
      requiredEnvVars: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'],
      setupSteps: [
        'Provide an SMTP relay (Postmark, Resend, SES, or Mailgun) in server environment variables.',
        'Verify your sender domain SPF/DKIM records.',
      ],
    },
    {
      id: 'admin_passcode',
      name: 'Administrator Setup Gate',
      category: 'security',
      configured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.length > 0),
      detail: process.env.ADMIN_PASSCODE
        ? 'ADMIN_PASSCODE environment variable is active.'
        : 'ADMIN_PASSCODE is unset. First-run admin claim is available once on /admin until an admin account is created.',
      requiredEnvVars: ['ADMIN_PASSCODE', 'SESSION_SECRET'],
      setupSteps: [
        'Claim your initial administrator account on /admin or set ADMIN_PASSCODE and SESSION_SECRET in server environment secrets before sharing publicly.',
      ],
    },
  ];

  return {
    checkedAt: new Date().toISOString(),
    nodeVersion: process.version,
    platform: `${process.platform} (${process.arch})`,
    canCompileRealApk,
    canSignReleaseApk,
    integrations,
  };
}
