import request from 'supertest';
import app from '../app';
import { authHeader, prismaMock } from './setup';

describe('Driver role security, field_reports staging, case-number allocation, and atomic registration', () => {
  const driverHeader = authHeader('Driver', 'driver-user-1');
  const adminHeader = authHeader('Admin', 'admin-user-1');
  const doctorHeader = authHeader('Doctor', 'doctor-user-1');
  const dataEntryHeader = authHeader('Data Entry', 'data-entry-1');

  const currentYear = new Date().getFullYear();

  const blockedDriverRoutes: Array<{ method: 'get' | 'post' | 'patch' | 'put' | 'delete'; path: string }> = [
    { method: 'get', path: '/api/cases' },
    { method: 'post', path: '/api/cases' },
    { method: 'get', path: '/api/cases/next-number' },
    { method: 'get', path: '/api/cases/export' },
    { method: 'get', path: '/api/cases/case-1' },
    { method: 'patch', path: '/api/cases/case-1' },
    { method: 'post', path: '/api/cases/case-1/qr' },
    { method: 'get', path: '/api/field-reports' },
    { method: 'get', path: '/api/field-reports/count' },
    { method: 'get', path: '/api/field-reports/fr-1' },
    { method: 'delete', path: '/api/field-reports/fr-1' },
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

  it.each(blockedDriverRoutes)('returns 403 for Driver on $method $path', async ({ method, path }) => {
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

  it('rejects non-Driver roles from POST /api/field-reports with 403', async () => {
    for (const header of [adminHeader, doctorHeader, dataEntryHeader]) {
      const res = await request(app).post('/api/field-reports').set(header).send({});
      expect(res.status).toBe(403);
    }
  });

  it('creates a staging field_report with server-assigned caseNumber, ignores spoofed fields, and preserves Kannada UTF-8', async () => {
    (prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: any) => fn(prismaMock));
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([{ caseNumber: `PFA-${currentYear}-001` }] as any);
    (prismaMock.fieldReport.findMany as jest.Mock).mockResolvedValue([] as any);
    (prismaMock.fieldReport.create as jest.Mock).mockImplementation(async ({ data }: any) => ({
      id: 'fr-new-1',
      ...data,
      createdAt: new Date('2026-12-05T09:00:00.000Z'),
    }));

    const res = await request(app)
      .post('/api/field-reports')
      .set(driverHeader)
      .send({
        rescuedAt: '2026-12-05 14:30',
        rescueArea: 'ಗೋಕುಲಂ',
        address: '3ನೇ ಕ್ರಾಸ್ ಹತ್ತಿರ',
        reporterName: 'ಸುರೇಶ್',
        reporterPhone: '9876543210',
        reporterAddress: 'ಮೈಸೂರು',
        animalType: 'Dog',
        // Spoofed fields that must be ignored:
        caseNumber: 'SPOOF-999',
        submittedById: 'attacker-id',
      });

    expect(res.status).toBe(201);
    expect(res.body.caseNumber).toBe(`PFA-${currentYear}-002`);
    expect(prismaMock.fieldReport.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          caseNumber: `PFA-${currentYear}-002`,
          rescueArea: 'ಗೋಕುಲಂ',
          address: '3ನೇ ಕ್ರಾಸ್ ಹತ್ತಿರ',
          reporterName: 'ಸುರೇಶ್',
          reporterPhone: '9876543210',
          submittedById: 'driver-user-1',
        }),
      })
    );
    expect(prismaMock.case.create).not.toHaveBeenCalled();
  });

  it('returns 400 for Driver POST /api/field-reports on missing fields or invalid phone', async () => {
    const missingRes = await request(app)
      .post('/api/field-reports')
      .set(driverHeader)
      .send({ animalType: 'Dog' });
    expect(missingRes.status).toBe(400);

    const badPhoneRes = await request(app)
      .post('/api/field-reports')
      .set(driverHeader)
      .send({
        rescuedAt: '2026-12-05 14:30',
        rescueArea: 'Gokulam',
        address: 'Main Road',
        reporterName: 'Raju',
        reporterPhone: '12345',
        reporterAddress: 'Mysuru',
        animalType: 'Dog',
      });
    expect(badPhoneRes.status).toBe(400);
  });

  it('allocates 10 distinct case numbers across 10 parallel Driver submissions', async () => {
    const allocated: string[] = [];
    let lockChain = Promise.resolve();
    (prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: any) => {
      const run = lockChain.then(() => fn(prismaMock));
      lockChain = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    });
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([] as any);
    (prismaMock.fieldReport.findMany as jest.Mock).mockImplementation(async () =>
      allocated.map(num => ({ caseNumber: num })) as any
    );
    (prismaMock.fieldReport.create as jest.Mock).mockImplementation(async ({ data }: any) => {
      allocated.push(data.caseNumber);
      return { id: `fr-${allocated.length}`, ...data };
    });

    const payload = {
      rescuedAt: '2026-12-05 14:30',
      rescueArea: 'Gokulam',
      address: 'Main Road',
      reporterName: 'Raju',
      reporterPhone: '9876543210',
      reporterAddress: 'Mysuru',
      animalType: 'Dog',
    };

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => request(app).post('/api/field-reports').set(driverHeader).send(payload))
    );

    expect(responses.every(r => r.status === 201)).toBe(true);
    const numbers = responses.map(r => r.body.caseNumber);
    expect(new Set(numbers).size).toBe(10);
    expect(numbers).toContain(`PFA-${currentYear}-001`);
    expect(numbers).toContain(`PFA-${currentYear}-010`);
  });

  it('skips numbers reserved in field_reports for doctor-side GET /api/cases/next-number', async () => {
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([{ caseNumber: `PFA-${currentYear}-001` }] as any);
    (prismaMock.fieldReport.findMany as jest.Mock).mockResolvedValue([{ caseNumber: `PFA-${currentYear}-002` }] as any);

    const res = await request(app).get('/api/cases/next-number').set(doctorHeader);
    expect(res.status).toBe(200);
    expect(res.body.caseNumber).toBe(`PFA-${currentYear}-003`);
  });

  it('enforces staff permissions on /api/field-reports GET, /count, and DELETE', async () => {
    (prismaMock.fieldReport.findMany as jest.Mock).mockResolvedValue([] as any);
    (prismaMock.fieldReport.count as jest.Mock).mockResolvedValue(2);
    (prismaMock.fieldReport.findUnique as jest.Mock).mockResolvedValue({ id: 'fr-1' } as any);

    expect((await request(app).get('/api/field-reports').set(dataEntryHeader)).status).toBe(200);
    expect((await request(app).get('/api/field-reports/count').set(doctorHeader)).body).toEqual({ count: 2 });
    expect((await request(app).delete('/api/field-reports/fr-1').set(dataEntryHeader)).status).toBe(403);
    expect((await request(app).delete('/api/field-reports/fr-1').set(doctorHeader)).status).toBe(204);
  });

  it('atomically creates case with report caseNumber and deletes field_report in one transaction', async () => {
    (prismaMock.fieldReport.findUnique as jest.Mock).mockResolvedValue({
      id: 'fr-10',
      caseNumber: `PFA-${currentYear}-010`,
    } as any);
    (prismaMock.case.findMany as jest.Mock).mockResolvedValue([] as any);
    (prismaMock.$transaction as jest.Mock).mockImplementation(async (fn: any) => fn(prismaMock));
    (prismaMock.fieldReport.deleteMany as jest.Mock).mockResolvedValue({ count: 1 } as any);
    (prismaMock.case.create as jest.Mock).mockImplementation(async ({ data }: any) => data);

    const res = await request(app)
      .post('/api/cases')
      .set(doctorHeader)
      .send({
        fieldReportId: 'fr-10',
        caseNumber: 'CLIENT-TRIED-TO-CHANGE',
        title: `Dog Rescue - PFA-${currentYear}-010`,
        description: 'Age: Adult\nGender: Male',
        location: 'Gokulam, 3rd Cross',
      });

    expect(res.status).toBe(201);
    expect(res.body.caseNumber).toBe(`PFA-${currentYear}-010`);
    expect(prismaMock.$transaction).toHaveBeenCalled();
    expect(prismaMock.fieldReport.deleteMany).toHaveBeenCalledWith({ where: { id: 'fr-10' } });
    expect(prismaMock.case.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({ fieldReportId: 'fr-10' }),
      })
    );
  });

  it('leaves field_report intact on duplicate failure and returns 409 when registering a consumed report', async () => {
    (prismaMock.fieldReport.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'fr-11',
      caseNumber: `PFA-${currentYear}-011`,
    } as any);
    (prismaMock.case.findMany as jest.Mock).mockResolvedValueOnce([{ id: 'c-dup', caseNumber: `PFA-${currentYear}-011` }] as any);

    const dupRes = await request(app)
      .post('/api/cases')
      .set(doctorHeader)
      .send({
        fieldReportId: 'fr-11',
        title: `Dog Rescue - PFA-${currentYear}-011`,
        description: 'Notes',
        location: 'Gokulam',
      });
    expect(dupRes.status).toBe(409);
    expect(prismaMock.fieldReport.deleteMany).not.toHaveBeenCalled();

    // Already consumed report
    (prismaMock.fieldReport.findUnique as jest.Mock).mockResolvedValueOnce(null);
    const secondRes = await request(app)
      .post('/api/cases')
      .set(doctorHeader)
      .send({
        fieldReportId: 'fr-11',
        title: `Dog Rescue - PFA-${currentYear}-011`,
        description: 'Notes',
        location: 'Gokulam',
      });
    expect(secondRes.status).toBe(409);
    expect(prismaMock.case.create).not.toHaveBeenCalled();
  });
});
