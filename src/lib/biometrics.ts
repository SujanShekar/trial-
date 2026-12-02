import { apiFetch } from './api';

export type IdentifyStatus = 'MATCH' | 'LOW_CONFIDENCE' | 'UNKNOWN';
export type IdentifyModality = 'nose' | 'body';

export const identifyDog = async (file: File, modality: IdentifyModality) => {
  const form = new FormData();
  form.append('modality', modality);
  form.append('image', file);
  return apiFetch('/api/biometrics/identify', { method: 'POST', body: form });
};

export const biometricStatus = () => apiFetch('/api/biometrics/status');
