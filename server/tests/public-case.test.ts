import request from 'supertest';
import app from '../app';
import { prismaMock } from './setup';

describe('GET /api/public/cases/:caseNumber', () => {
  it('returns only safe public animal details without auth and strips reporter PII', async () => {
    (prismaMock.case.findFirst as jest.Mock).mockResolvedValue({
      id: 'de978d27-6b4e-4303-bf6c-e6fc9ebede0a',
      caseNumber: 'PFA-2026-004',
      title: 'Dog Rescue - PFA-2026-004',
      status: 'open',
      location: 'Adipampa Road, 123',
      imageUrl: '/api/uploads/photo.jpg',
      createdAt: new Date('2026-12-03T10:55:00.000Z'),
      description:
        'Age: Adult Gender: Male Brown coat\nReporter: sujan (1234567890)\nReporter Address: Private street',
      hasNoseVector: true,
      hasBodyVector: false,
      reuploadAllowed: false,
      biometricMetadata: { nose_frames_enrolled: 11 },
      qrCodeDataUrl: 'data:image/png;base64,abc',
    } as any);

    const res = await request(app).get('/api/public/cases/PFA-2026-004');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      caseNumber: 'PFA-2026-004',
      title: 'Dog Rescue - PFA-2026-004',
      status: 'open',
      location: 'Adipampa Road, 123',
      imageUrl: '/api/uploads/photo.jpg',
      date: '2026-12-03',
      description: 'Age: Adult Gender: Male Brown coat',
    });
    expect(res.body).not.toHaveProperty('id');
    expect(res.body).not.toHaveProperty('hasNoseVector');
    expect(res.body).not.toHaveProperty('hasBodyVector');
    expect(res.body).not.toHaveProperty('reuploadAllowed');
    expect(res.body).not.toHaveProperty('biometricMetadata');
    expect(res.body).not.toHaveProperty('qrCodeDataUrl');
    expect(res.body).not.toHaveProperty('createdAt');
  });

  it('returns 404 when no case matches', async () => {
    (prismaMock.case.findFirst as jest.Mock).mockResolvedValue(null);
    const res = await request(app).get('/api/public/cases/PFA-9999-999');
    expect(res.status).toBe(404);
  });
});
