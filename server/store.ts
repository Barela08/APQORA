import crypto from 'crypto';
import os from 'os';
import path from 'path';

function resolveDataDir(): string {
  if (process.env.APQORA_DATA_DIR) {
    return path.resolve(process.env.APQORA_DATA_DIR);
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'apqora-data');
  }
  return path.resolve(process.cwd(), 'data');
}

export const DATA_DIR = resolveDataDir();
export const ARTIFACTS_DIR = path.join(DATA_DIR, 'artifacts');

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}
