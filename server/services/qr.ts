import { execFile } from 'child_process';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const serviceUrl = () => (process.env.BIOMETRIC_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const qrScriptPath = () => path.resolve(process.cwd(), 'vidog_pure_cosine_similarity', 'qr_generator.py');

/**
 * Extract trailing digits for the QR strip URL (e.g. "PFA-2026-004" -> "004").
 * Falls back to any digits in caseNumber/fallbackId, or "000" if none exist.
 */
export const extractQrDigits = (caseNumber: string, fallbackId?: string): string => {
  const trailing = String(caseNumber || '').trim().match(/(\d+)$/)?.[1];
  if (trailing) return trailing;
  const anyDigits = String(caseNumber || '').replace(/\D/g, '');
  if (anyDigits) return anyDigits;
  const fromId = String(fallbackId || '').replace(/\D/g, '').slice(0, 8);
  return fromId || '000';
};

async function generateViaPythonService(digits: string, baseUrl?: string): Promise<string | null> {
  if (process.env.BIOMETRIC_ENABLED !== 'true') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const form = new FormData();
    form.append('digits', digits);
    if (baseUrl) form.append('base_url', baseUrl);
    const res = await fetch(`${serviceUrl()}/api/v1/qr`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { dataUrl?: string };
    return typeof payload?.dataUrl === 'string' && payload.dataUrl.startsWith('data:image/png;base64,')
      ? payload.dataUrl
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function generateViaScript(digits: string, baseUrl?: string): Promise<string | null> {
  const pythonBin = process.env.PYTHON_BIN || 'python';
  const args = [qrScriptPath(), digits, '--json'];
  if (baseUrl) args.push('--base-url', baseUrl);
  try {
    const { stdout } = await execFileAsync(pythonBin, args, {
      timeout: 20000,
      maxBuffer: 5 * 1024 * 1024,
    });
    const payload = JSON.parse(stdout.trim()) as { success?: boolean; dataUrl?: string };
    return payload?.success && typeof payload.dataUrl === 'string' ? payload.dataUrl : null;
  } catch (err) {
    console.warn('[qr] Failed to generate QR via Python script:', err instanceof Error ? err.message : err);
    return null;
  }
}

export const generateCaseQr = async (caseNumber: string, fallbackId?: string): Promise<string | null> => {
  if (process.env.NODE_ENV === 'test') return null;
  const digits = extractQrDigits(caseNumber, fallbackId);
  const baseUrl = process.env.QR_BASE_URL?.trim() || undefined;
  return (await generateViaPythonService(digits, baseUrl)) || (await generateViaScript(digits, baseUrl));
};
