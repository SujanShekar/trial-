const enabled = () => process.env.BIOMETRIC_ENABLED === 'true';
const serviceUrl = () => (process.env.BIOMETRIC_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface BiometricMetadata {
  case_id: string;
  created_at: string;
  updated_at: string;
  nose_frames_enrolled: number;
  body_frames_enrolled: number;
  has_nose_stream: boolean;
  has_body_stream: boolean;
  nose_blurry_fallback_used?: boolean;
  body_blurry_fallback_used?: boolean;
}

export interface IdentifyCandidate {
  case_id: string;
  similarity_score: number;
  status: 'MATCH' | 'LOW_CONFIDENCE' | 'UNKNOWN' | string;
  rule_applied?: string;
  metadata?: Record<string, unknown>;
}

export interface IdentifyResponse {
  status: 'MATCH' | 'LOW_CONFIDENCE' | 'UNKNOWN';
  top_match: IdentifyCandidate | null;
  candidates: IdentifyCandidate[];
  message?: string;
}

export interface VideoStreamInput {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

export type BiometricResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; streamErrors?: { nose?: string; body?: string } };

const timeoutFetch = async (url: string, init: RequestInit, timeout: number) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const errorResult = (error: unknown): BiometricResult<never> => ({
  ok: false,
  status: 503,
  error: error instanceof Error && error.name === 'AbortError' ? 'Service request timed out' : 'Biometric service unavailable',
});

export const biometricHealth = async (): Promise<boolean> => {
  if (!enabled()) return false;
  try {
    return (await timeoutFetch(`${serviceUrl()}/health`, {}, 5000)).ok;
  } catch {
    return false;
  }
};

export const registerDog = async (
  caseId: string,
  streams: { noseVideo?: VideoStreamInput; bodyVideo?: VideoStreamInput }
): Promise<BiometricResult<BiometricMetadata>> => {
  if (!enabled()) return { ok: false, status: 503, error: 'Biometric service is disabled' };
  if (!uuid.test(caseId)) return { ok: false, status: 400, error: 'Invalid case id' };
  if (!streams.noseVideo && !streams.bodyVideo) return { ok: false, status: 400, error: 'No biometric video available' };

  try {
    const form = new FormData();
    form.append('case_id', caseId);
    if (streams.noseVideo) {
      form.append(
        'nose_video',
        new Blob([new Uint8Array(streams.noseVideo.buffer)], { type: streams.noseVideo.mimetype }),
        streams.noseVideo.originalname || 'nose_video.mp4'
      );
    }
    if (streams.bodyVideo) {
      form.append(
        'body_video',
        new Blob([new Uint8Array(streams.bodyVideo.buffer)], { type: streams.bodyVideo.mimetype }),
        streams.bodyVideo.originalname || 'body_video.mp4'
      );
    }

    const response = await timeoutFetch(
      `${serviceUrl()}/api/v1/register`,
      { method: 'POST', body: form },
      Number(process.env.BIOMETRIC_REGISTER_TIMEOUT_MS || 120000)
    );

    if (!response.ok) {
      const body = await response.json().catch(() => ({} as Record<string, any>));
      return {
        ok: false,
        status: response.status,
        error: typeof body?.detail === 'string' ? body.detail : 'Biometric registration failed',
        streamErrors: body?.errors && typeof body.errors === 'object' ? body.errors : undefined,
      };
    }

    const payload = (await response.json()) as { metadata?: BiometricMetadata };
    const meta = payload?.metadata;
    if (
      !meta ||
      (streams.noseVideo && !meta.has_nose_stream) ||
      (streams.bodyVideo && !meta.has_body_stream)
    ) {
      return {
        ok: false,
        status: 422,
        error: 'Biometric service did not confirm vector storage for all requested streams',
        streamErrors: {
          ...(streams.noseVideo && !meta?.has_nose_stream ? { nose: 'Nose vectors were not stored' } : {}),
          ...(streams.bodyVideo && !meta?.has_body_stream ? { body: 'Body vectors were not stored' } : {}),
        },
      };
    }

    console.info(`[biometrics] registered case ${caseId}`);
    return { ok: true, data: meta };
  } catch (error) {
    return errorResult(error);
  }
};

export const identifyDog = async (
  imageBuffer: Buffer,
  mime: string,
  modality: 'nose' | 'body'
): Promise<BiometricResult<IdentifyResponse>> => {
  if (!enabled()) return { ok: false, status: 503, error: 'Biometric service is disabled' };
  try {
    const form = new FormData();
    form.append('modality', modality);
    form.append('image', new Blob([new Uint8Array(imageBuffer)], { type: mime }), 'query-image');

    const response = await timeoutFetch(
      `${serviceUrl()}/api/v1/identify`,
      { method: 'POST', body: form },
      Number(process.env.BIOMETRIC_IDENTIFY_TIMEOUT_MS || 60000)
    );

    if (!response.ok) {
      const body = await response.json().catch(() => ({} as Record<string, any>));
      return {
        ok: false,
        status: response.status,
        error: typeof body?.detail === 'string' ? body.detail : 'Identification service unavailable',
      };
    }

    return { ok: true, data: (await response.json()) as IdentifyResponse };
  } catch (error) {
    return errorResult(error);
  }
};

export const deleteDogBiometrics = async (caseId: string): Promise<{ ok: boolean; status: number; error?: string }> => {
  const token = (process.env.ADMIN_DELETE_TOKEN || '').trim();
  if (!token) {
    return { ok: false, status: 503, error: 'ADMIN_DELETE_TOKEN is not configured' };
  }
  try {
    const response = await timeoutFetch(
      `${serviceUrl()}/api/v1/case/${encodeURIComponent(caseId)}`,
      { method: 'DELETE', headers: { 'X-Admin-Token': token } },
      Number(process.env.BIOMETRIC_IDENTIFY_TIMEOUT_MS || 60000)
    );
    if (!response.ok) {
      const body = await response.json().catch(() => ({} as Record<string, any>));
      return { ok: false, status: response.status, error: body?.detail || 'Failed to delete biometrics' };
    }
    return { ok: true, status: response.status };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      error: error instanceof Error ? error.message : 'Biometric service unavailable',
    };
  }
};
