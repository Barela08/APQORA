import crypto from 'crypto';
import path from 'path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const ARTIFACTS_DIR = path.join(DATA_DIR, 'artifacts');

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}
