import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getEnv } from './env';
import { AppError } from './security';

function deriveAesKey(purpose: string, secret?: string): Buffer {
  const baseSecret = secret || getEnv().sessionSecret;
  return createHash('sha256').update(`${purpose}:${baseSecret}`).digest();
}

export function normalizeBankAccountNumber(raw: string): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 20) {
    throw new AppError('เลขบัญชีธนาคารต้องเป็นตัวเลข 8–20 หลัก');
  }
  return digits;
}

export function maskBankAccountNumber(raw: string): { last4: string; masked: string } {
  const digits = raw.replace(/[^0-9]/g, '');
  const last4 = digits.slice(-4);
  const hiddenCount = Math.max(0, digits.length - 4);
  const hidden = 'x'.repeat(hiddenCount);
  const masked = hidden ? `${hidden.replace(/(.{3})(?=.)/g, '$1-')}-${last4}` : last4;
  return { last4, masked };
}

export function encryptBankAccountNumber(accountNumber: string, secret?: string): string {
  const clean = normalizeBankAccountNumber(accountNumber);
  const key = deriveAesKey('agency-bank-account-v1', secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptBankAccountNumber(sealed: string, secret?: string): string {
  if (!sealed) return '';
  const parts = sealed.split('.');
  if (parts.length !== 3) throw new AppError('ข้อมูลบัญชีธนาคารไม่ถูกต้อง');
  const [ivB64, tagB64, dataB64] = parts;
  const key = deriveAesKey('agency-bank-account-v1', secret);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const plain = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
  return plain.toString('utf8');
}

const DOC_URL_TTL_SEC = 15 * 60;

export function signPayoutDocumentUrl(
  kind: 'bank-proof' | 'payout-proof',
  entityId: string,
  ttlSeconds = DOC_URL_TTL_SEC,
  secret?: string,
  nowMs = Date.now(),
): string {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const sig = createHmac('sha256', deriveAesKey('payout-doc-url-v1', secret))
    .update(`${kind}:${entityId}:${exp}`)
    .digest('base64url');
  return `/api/payout-documents/${kind}/${encodeURIComponent(entityId)}?exp=${exp}&sig=${sig}`;
}

export function verifyPayoutDocumentSignature(
  kind: string,
  entityId: string,
  expStr: string | null,
  sigStr: string | null,
  secret?: string,
  nowMs = Date.now(),
): boolean {
  if (!['bank-proof', 'payout-proof'].includes(kind) || !entityId || !expStr || !sigStr) return false;
  if (!/^\d+$/.test(expStr)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const expected = createHmac('sha256', deriveAesKey('payout-doc-url-v1', secret))
    .update(`${kind}:${entityId}:${exp}`)
    .digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(sigStr, 'base64url');
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
