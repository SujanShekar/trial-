import request from 'supertest';
import app from '../app';
import { authHeader, prismaMock } from './setup';

describe('Driver role security, field-report intake, and doctor completion', () => {
  const driverHeader = authHeader('Driver', 'driver-user-1');
  const doctorHeader = authHeader('Doctor', 'doctor-user-1');
  const dataEntryHeader = authHeader('Data Entry', 'data-entry-1');

  const blockedRoutes: Array<{ method: 'get' | 'post' | 'patch' | 'put' | 'delete'; path: string }> = [
    { method: 'get', path: '/api/cases' },
    { method: 'get', path: '/api/cases/next-number' },
    { method: 'get', path: '/api/cases/export' },
    { method: 'get', path: '/api/cases/case-1' },
    { method: 'patch', path: '/api/cases/case-1' },
    { method: 'post', path: '/api/cases/case-1/qr' },
    { method: 'get', path: '/api/animals' },
    { method: 'post', path: '/api/animals' },
    { method: 'get', path: '/api/wildlife' },
    { method: 'post', path: '/api/wildlife' },
    { method: 'get', path: '/api/staff' },
    { method: 'post', path: '/api/staff' },
    { method: 'get', path: '/api/inventory/medicines' },
    { method: 'get', path: '/api/inventory/housekeeping' },
    { method: 'get', path: '/api/inventory/items' },
    { method: 'get', path: '/api/clinical-entries' },
    { method: 'post', path: '/api/clinical-entries' },
    { method: 'get', path: '/api/medicine-usages' },
    { method: 'get', path: '/api/donations' },
    { method: 'get', path: '/api/adoptions' },
    { method: 'get', path: '/api/declarations' },
    { method: 'get', path: '/api/abc-records' },
    { method: 'get', path: '/api/users' },
    { method: 'post', path: '/api/users' },
    { method: 'put', path: '/api/users/u-1' },
    { method: 'delete', path: '/api/users/u-1' },
    { method: 'get', path: '/api/admin/audit-logs' },
    { method: 'get', path: '/api/biometrics/status' },
    { method: 'post', path: '/api/biometrics/identify' },
    { method: 'post', path: '/api/upload' },
    { method: 'get', path: '/api/stats' },
    { method: 'get', path: '/api/search?q=dog' },
  ];

  it.each(blockedRoutes)('returns 403 for Driver on $method $path', async ({ method, path }) => {
    const res = await (request(app) as any)[method](path).set(driverHeader).send({});
    expect(res.status).toBe(403);
  });

  it('allows Driver to update own profile via PATCH /api/users/me', async () => {
    (prismaMock.user.update as jest.Mock).mockResolvedValue({
      id: 'driver-user-1',
      fullName: 'Ramesh Driver',
      email: 'driver@pfamysuru.org',
      phone: '9876543210',
      role: 'Driver',
      isActive: true,
    } as any);

    const res = await request(app)
      .patch('/api/users/me')
      .set(driverHeader)
      .send({ fullName: 'Ramesh Driver', phone: '9876543210' });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe('Driver');
  });

  it('creates a field_reported case with N/A placeholders, ignores extra fields, and preserves Kannada UTF-8', async () => {
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([]);
    (prismaMock.case.create as jest.Mock).mockImplementation(async ({ data }: any) => ({
      ...data,
      createdAt: new Date('2026-12-04T09:00:00.000Z'),
    }));

    const res = await request(app)
      .post('/api/cases')
      .set(driverHeader)
      .send({
        caseNumber: 'PFA-2026-099',
        rescueDateTime: '2026-12-04 14:30',
        rescueArea: 'ಗೋಕುಲಂ',
        detailedAddress: '3ನೇ ಕ್ರಾಸ್ ಹತ್ತಿರ',
        reporterName: 'ಸುರೇಶ್',
        reporterPhone: '9876543210',
        reporterAddress: 'ಮೈಸೂರು',
        animalType: 'Dog',
        // Spoofed fields that must be ignored/forced:
        status: 'closed',
        intakeStage: 'complete',
        reportedById: 'attacker-id',
        hasNoseVector: true,
        biometricStatus: 'enrolled',
        imageUrl: '/api/uploads/spoof.jpg',
      });

    expect(res.status).toBe(201);
    expect(prismaMock.case.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          caseNumber: 'PFA-2026-099',
          status: 'open',
          intakeStage: 'field_reported',
          reportedById: 'driver-user-1',
          hasNoseVector: false,
          hasBodyVector: false,
          biometricStatus: 'none',
          imageUrl: null,
          location: 'ಗೋಕುಲಂ, 3ನೇ ಕ್ರಾಸ್ ಹತ್ತಿರ',
        }),
      })
    );
    expect(res.body.description).toContain('Age: N/A');
    expect(res.body.description).toContain('Gender: N/A');
    expect(res.body.description).not.toContain('NaN');
    expect(res.body.description).toContain('ಸುರೇಶ್ (9876543210)');
    expect(res.body.intakeStage).toBe('field_reported');
  });

  it('returns 400 for Driver POST /api/cases when a required field is missing or phone is invalid', async () => {
    const missingRes = await request(app)
      .post('/api/cases')
      .set(driverHeader)
      .send({ caseNumber: 'PFA-2026-100', animalType: 'Dog' });
    expect(missingRes.status).toBe(400);

    const badPhoneRes = await request(app)
      .post('/api/cases')
      .set(driverHeader)
      .send({
        caseNumber: 'PFA-2026-100',
        rescueDateTime: '2026-12-04 14:30',
        rescueArea: 'Gokulam',
        detailedAddress: 'Main Road',
        reporterName: 'Raju',
        reporterPhone: '12345',
        reporterAddress: 'Mysuru',
        animalType: 'Dog',
      });
    expect(badPhoneRes.status).toBe(400);
  });

  it('returns 409 for Driver POST /api/cases on duplicate caseNumber', async () => {
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([{ id: 'c1', caseNumber: 'PFA-2026-099' }] as any);
    const res = await request(app)
      .post('/api/cases')
      .set(driverHeader)
      .send({
        caseNumber: 'PFA-2026-099',
        rescueDateTime: '2026-12-04 14:30',
        rescueArea: 'Gokulam',
        detailedAddress: 'Main Road',
        reporterName: 'Raju',
        reporterPhone: '9876543210',
        reporterAddress: 'Mysuru',
        animalType: 'Dog',
      });
    expect(res.status).toBe(409);
  });

  it('transitions field_reported to complete when a Doctor saves clinical details', async () => {
    (prismaMock.case.findUnique as jest.Mock).mockResolvedValue({
      id: 'case-field-1',
      caseNumber: 'PFA-2026-099',
      title: 'Dog Rescue - PFA-2026-099',
      intakeStage: 'field_reported',
      hasNoseVector: false,
      hasBodyVector: false,
    } as any);
    (prismaMock.case.update as jest.Mock).mockImplementation(async ({ data }: any) => ({
      id: 'case-field-1',
      caseNumber: 'PFA-2026-099',
      ...data,
    }));

    const res = await request(app)
      .patch('/api/cases/case-field-1')
      .set(doctorHeader)
      .send({
        description: 'Age: Adult\nGender: Male\n\nMinor leg injury\n\nReporter: Raju (9876543210)\nReporter Address: Mysuru',
        status: 'under_treatment',
      });

    expect(res.status).toBe(200);
    expect(prismaMock.case.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          intakeStage: 'complete',
        }),
      })
    );
    expect(res.body.intakeStage).toBe('complete');
  });

  it('keeps Doctor and Data Entry behavior unchanged', async () => {
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([]);
    (prismaMock.case.count as jest.Mock).mockResolvedValue(0);
    const listRes = await request(app).get('/api/cases').set(doctorHeader);
    expect(listRes.status).toBe(200);

    (prismaMock.case.create as jest.Mock).mockImplementation(async ({ data }: any) => ({
      ...data,
      intakeStage: 'complete',
    }));
    const createRes = await request(app)
      .post('/api/cases')
      .set(dataEntryHeader)
      .send({
        caseNumber: 'PFA-2026-101',
        title: 'Cat Rescue - PFA-2026-101',
        description: 'Healthy cat',
        location: 'Hebbal',
      });
    expect(createRes.status).toBe(201);
  });
});
