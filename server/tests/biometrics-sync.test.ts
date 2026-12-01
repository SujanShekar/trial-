import { jest } from '@jest/globals';
import request from 'supertest';
import app from '../app';
import { authHeader, prismaMock } from './setup';

const originalFetch = global.fetch;

describe('Synchronous biometrics, dog-only rules, and identify pass-through', () => {
  beforeEach(() => {
    process.env.BIOMETRIC_ENABLED = 'true';
    process.env.BIOMETRIC_SERVICE_URL = 'http://127.0.0.1:8000';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.BIOMETRIC_ENABLED;
  });

  it('rejects biometric video uploads for non-dog cases with 400 and never calls Python', async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as any;
    prismaMock.case.findMany.mockResolvedValue([] as any);

    const res = await request(app)
      .post('/api/cases')
      .set(authHeader('Admin'))
      .field('caseNumber', 'PFA-2026-901')
      .field('title', 'Cat Rescue - PFA-2026-901')
      .field('animalType', 'Cat')
      .field('location', 'Mysuru')
      .field('description', 'Injured cat')
      .attach('nose_video', Buffer.from('fake-video'), { filename: 'nose.mp4', contentType: 'video/mp4' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/only available for dogs/i);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prismaMock.case.create).not.toHaveBeenCalled();
  });

  it('returns 422 and writes nothing to DB when Python vector generation fails on create', async () => {
    prismaMock.case.findMany.mockResolvedValue([] as any);
    global.fetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          detail: 'Vector generation failed',
          errors: { nose: 'Could not extract sharp nose frames' },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    const res = await request(app)
      .post('/api/cases')
      .set(authHeader('Admin'))
      .field('caseNumber', 'PFA-2026-902')
      .field('title', 'Dog Rescue - PFA-2026-902')
      .field('animalType', 'Dog')
      .field('location', 'Mysuru')
      .field('description', 'Stray dog')
      .attach('nose_video', Buffer.from('fake-nose'), { filename: 'nose.mp4', contentType: 'video/mp4' });

    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual({ nose: 'Could not extract sharp nose frames' });
    expect(prismaMock.case.create).not.toHaveBeenCalled();
  });

  it('creates case with same UUID and vector flags only after Python confirms storage', async () => {
    prismaMock.case.findMany.mockResolvedValue([] as any);
    let sentCaseId = '';
    global.fetch = jest.fn(async (_url: any, init: any) => {
      const form = init.body as FormData;
      sentCaseId = String(form.get('case_id') || '');
      return new Response(
        JSON.stringify({
          status: 'success',
          case_id: sentCaseId,
          metadata: {
            case_id: sentCaseId,
            created_at: '2026-11-27 10:00:00',
            updated_at: '2026-11-27 10:00:00',
            nose_frames_enrolled: 45,
            body_frames_enrolled: 0,
            has_nose_stream: true,
            has_body_stream: false,
            nose_blurry_fallback_used: false,
            body_blurry_fallback_used: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    (prismaMock.case.create as any).mockImplementation(async ({ data }: any) => ({ ...data }));

    const res = await request(app)
      .post('/api/cases')
      .set(authHeader('Admin'))
      .field('caseNumber', 'PFA-2026-903')
      .field('title', 'Dog Rescue - PFA-2026-903')
      .field('animalType', 'Dog')
      .field('location', 'Mysuru')
      .field('description', 'Stray dog')
      .attach('nose_video', Buffer.from('fake-nose'), { filename: 'nose.mp4', contentType: 'video/mp4' });

    expect(res.status).toBe(201);
    expect(sentCaseId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(res.body.id).toBe(sentCaseId);
    expect(res.body.hasNoseVector).toBe(true);
    expect(res.body.hasBodyVector).toBe(false);
    expect(res.body.reuploadAllowed).toBe(false);
    expect(res.body.biometricStatus).toBe('enrolled');
  });

  it('returns 409 when uploading to a locked stream on edit', async () => {
    const caseId = '11111111-1111-4111-8111-111111111111';
    prismaMock.case.findUnique.mockResolvedValue({
      id: caseId,
      caseNumber: 'PFA-2026-904',
      title: 'Dog Rescue - PFA-2026-904',
      hasNoseVector: true,
      hasBodyVector: false,
      biometricMetadata: { nose_blurry_fallback_used: false, body_blurry_fallback_used: false },
    } as any);

    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as any;

    const res = await request(app)
      .patch(`/api/cases/${caseId}`)
      .set(authHeader('Admin'))
      .attach('nose_video', Buffer.from('fake-nose'), { filename: 'nose.mp4', contentType: 'video/mp4' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('vectors already stored');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prismaMock.case.update).not.toHaveBeenCalled();
  });

  it('allows re-upload when both streams are enrolled with blurry fallback', async () => {
    const caseId = '22222222-2222-4222-8222-222222222222';
    prismaMock.case.findUnique.mockResolvedValue({
      id: caseId,
      caseNumber: 'PFA-2026-905',
      title: 'Dog Rescue - PFA-2026-905',
      hasNoseVector: true,
      hasBodyVector: true,
      biometricMetadata: {
        nose_blurry_fallback_used: true,
        body_blurry_fallback_used: true,
        nose_frames_enrolled: 10,
        body_frames_enrolled: 10,
      },
    } as any);

    global.fetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          status: 'success',
          case_id: caseId,
          metadata: {
            case_id: caseId,
            created_at: '2026-11-27 10:00:00',
            updated_at: '2026-11-27 10:05:00',
            nose_frames_enrolled: 45,
            body_frames_enrolled: 10,
            has_nose_stream: true,
            has_body_stream: true,
            nose_blurry_fallback_used: false,
            body_blurry_fallback_used: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    (prismaMock.case.update as any).mockImplementation(async ({ data }: any) => ({ id: caseId, ...data }));

    const res = await request(app)
      .patch(`/api/cases/${caseId}`)
      .set(authHeader('Admin'))
      .field('location', 'Updated Mysuru')
      .attach('nose_video', Buffer.from('clear-nose'), { filename: 'nose.mp4', contentType: 'video/mp4' });

    expect(res.status).toBe(200);
    expect(res.body.hasNoseVector).toBe(true);
    expect(res.body.hasBodyVector).toBe(true);
    expect(res.body.reuploadAllowed).toBe(false);
  });

  it('passes through LOW_CONFIDENCE with up to 3 dog candidates and drops UNKNOWN/non-dog', async () => {
    global.fetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          status: 'LOW_CONFIDENCE',
          top_match: { case_id: 'dog-1', similarity_score: 0.72, status: 'LOW_CONFIDENCE' },
          candidates: [
            { case_id: 'dog-1', similarity_score: 0.72, status: 'LOW_CONFIDENCE' },
            { case_id: 'cat-1', similarity_score: 0.71, status: 'LOW_CONFIDENCE' },
            { case_id: 'dog-2', similarity_score: 0.69, status: 'LOW_CONFIDENCE' },
            { case_id: 'dog-3', similarity_score: 0.50, status: 'UNKNOWN' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    prismaMock.case.findMany.mockResolvedValue([
      { id: 'dog-1', caseNumber: 'PFA-1', title: 'Dog Rescue - PFA-1' },
      { id: 'cat-1', caseNumber: 'PFA-2', title: 'Cat Rescue - PFA-2' },
      { id: 'dog-2', caseNumber: 'PFA-3', title: 'Dog Rescue - PFA-3' },
      { id: 'dog-3', caseNumber: 'PFA-4', title: 'Dog Rescue - PFA-4' },
    ] as any);

    const res = await request(app)
      .post('/api/biometrics/identify')
      .set(authHeader('Doctor'))
      .field('modality', 'body')
      .attach('image', Buffer.from('fake-img'), { filename: 'dog.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('LOW_CONFIDENCE');
    expect(res.body.candidates).toHaveLength(2);
    expect(res.body.candidates.map((c: any) => c.case.id)).toEqual(['dog-1', 'dog-2']);
  });
});
