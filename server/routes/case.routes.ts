import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { prisma } from '../db';
import { sendError, sanitizeData } from '../utils';
import { findDuplicate } from '../lib/uniqueness';
import { registerDog, VideoStreamInput } from '../services/biometrics';
import { generateCaseQr } from '../services/qr';

const biometricsEnabled = () => process.env.BIOMETRIC_ENABLED === 'true';

const stripBiometricFields = (data: any) => {
  const {
    biometricStatus,
    biometricMetadata,
    biometricError,
    biometricAttempts,
    biometricUpdatedAt,
    hasNoseVector,
    hasBodyVector,
    reuploadAllowed,
    qrCodeDataUrl,
    intakeStage,
    animalType,
    videoUrl,
    noseVideoUrl,
    bodyVideoUrl,
    ...safe
  } = data;
  return safe;
};

export const computeReuploadAllowed = (record: any): boolean => {
  const meta = (record?.biometricMetadata as Record<string, any> | null) ?? {};
  return Boolean(
    record?.hasNoseVector &&
      record?.hasBodyVector &&
      meta.nose_blurry_fallback_used === true &&
      meta.body_blurry_fallback_used === true
  );
};

export const enrichCase = <T extends Record<string, any>>(record: T) => ({
  ...record,
  hasNoseVector: Boolean(record.hasNoseVector),
  hasBodyVector: Boolean(record.hasBodyVector),
  reuploadAllowed: computeReuploadAllowed(record),
  intakeStage: record.intakeStage || 'complete',
});

const DRIVER_ANIMAL_TYPES = new Set(['Dog', 'Cat', 'Cow', 'Other']);

const cleanText = (val: unknown, maxLen: number): string =>
  typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

function buildDriverCasePayload(body: any, userId?: string) {
  const caseNumber = cleanText(body?.caseNumber, 64);
  const rescueDateTime = cleanText(body?.rescueDateTime, 64);
  const rescueArea = cleanText(body?.rescueArea, 120);
  const detailedAddress = cleanText(body?.detailedAddress, 300);
  const reporterName = cleanText(body?.reporterName, 120);
  const reporterPhone = cleanText(body?.reporterPhone, 20).replace(/\D/g, '');
  const reporterAddress = cleanText(body?.reporterAddress, 300);
  const animalType = cleanText(body?.animalType, 32);
  const customAnimalType = cleanText(body?.customAnimalType, 80);

  if (
    !caseNumber ||
    !rescueDateTime ||
    !rescueArea ||
    !detailedAddress ||
    !reporterName ||
    !reporterAddress ||
    !DRIVER_ANIMAL_TYPES.has(animalType) ||
    (animalType === 'Other' && !customAnimalType)
  ) {
    return { error: 'All rescue fields are required' } as const;
  }

  if (!/^[0-9]\d{9}$/.test(reporterPhone)) {
    return { error: 'Reporter phone number must be a valid 10-digit number' } as const;
  }

  const finalAnimalType = animalType === 'Other' ? customAnimalType : animalType;
  const title = `${finalAnimalType} Rescue - ${caseNumber}`;
  const location = `${rescueArea}, ${detailedAddress}`;
  const description = [
    'Age: N/A',
    'Gender: N/A',
    `Rescue Date/Time: ${rescueDateTime}`,
    '',
    'N/A',
    '',
    `Reporter: ${reporterName} (${reporterPhone})`,
    `Reporter Address: ${reporterAddress}`,
  ].join('\n');

  return {
    caseNumber,
    data: {
      title,
      location,
      description,
      status: 'open' as const,
      intakeStage: 'field_reported' as const,
      reportedById: userId || null,
      imageUrl: null,
      biometricStatus: 'none' as const,
      hasNoseVector: false,
      hasBodyVector: false,
    },
  } as const;
}

const resolveAnimalType = (body: any, fallbackTitle?: string): string => {
  if (typeof body?.animalType === 'string' && body.animalType.trim()) {
    return body.animalType.trim();
  }
  const title = typeof body?.title === 'string' && body.title.trim() ? body.title : fallbackTitle || '';
  return title.split(' - ')[0]?.replace(/\s+Rescue$/i, '').trim() || '';
};

const isDogAnimalType = (body: any, fallbackTitle?: string): boolean =>
  resolveAnimalType(body, fallbackTitle).toLowerCase() === 'dog';

const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('video/')),
});

const parseOptionalCaseVideos = (req: Request, res: Response, next: NextFunction) => {
  if (!req.is('multipart/form-data')) return next();
  videoUpload.fields([
    { name: 'nose_video', maxCount: 1 },
    { name: 'body_video', maxCount: 1 },
  ])(req, res, (err: any) => {
    if (err) {
      return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
        error: err.code === 'LIMIT_FILE_SIZE' ? 'Video must be 300MB or smaller' : 'Invalid video upload',
      });
    }
    next();
  });
};

const toVideoInput = (file?: Express.Multer.File): VideoStreamInput | undefined =>
  file
    ? {
        buffer: file.buffer,
        mimetype: file.mimetype || 'video/mp4',
        originalname: file.originalname || 'video.mp4',
      }
    : undefined;

const router = Router();

// --- Cases with Pagination & Filtering ---
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.max(1, parseInt(req.query.limit as string) || 20);
    const skip = (page - 1) * limit;

    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'All').trim();
    const year = String(req.query.year || 'All').trim();
    const month = String(req.query.month || 'All').trim();
    const timeRange = String(req.query.timeRange || 'All').trim();

    const where: any = {};

    if (search) {
      where.OR = [
        { caseNumber: { contains: search, mode: 'insensitive' } },
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { location: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status !== 'All') {
      where.status = status;
    }

    const intakeStage = String(req.query.intakeStage || 'All').trim();
    if (intakeStage !== 'All') {
      where.intakeStage = intakeStage;
    }

    if (year !== 'All' || month !== 'All') {
      const filterYear = year !== 'All' ? parseInt(year) : new Date().getFullYear();
      const filterMonth = month !== 'All' ? parseInt(month) - 1 : 0;

      const startDate = new Date(filterYear, month !== 'All' ? filterMonth : 0, 1);
      const endDate = new Date(filterYear, month !== 'All' ? filterMonth + 1 : 12, 0, 23, 59, 59);

      where.createdAt = {
        gte: startDate,
        lte: endDate,
      };
    }

    if (timeRange !== 'All') {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let start: Date | undefined;
      let end: Date | undefined;

      if (timeRange === 'Today') {
        start = startOfToday;
        end = new Date(startOfToday);
        end.setDate(end.getDate() + 1);
      } else if (timeRange === 'Yesterday') {
        end = startOfToday;
        start = new Date(startOfToday);
        start.setDate(start.getDate() - 1);
      } else if (timeRange === 'This Week') {
        start = new Date(startOfToday);
        start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
        end = new Date(start);
        end.setDate(end.getDate() + 7);
      } else if (timeRange === 'Last Week') {
        end = new Date(startOfToday);
        end.setDate(end.getDate() - ((end.getDay() + 6) % 7));
        start = new Date(end);
        start.setDate(start.getDate() - 7);
      }

      if (start && end) where.createdAt = { gte: start, lt: end };
    }

    const [data, total] = await Promise.all([
      prisma.case.findMany({
        where,
        include: { reporter: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.case.count({ where }),
    ]);

    res.json({
      data: data.map(enrichCase),
      metadata: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    sendError(res, error, 'Failed to fetch cases');
  }
});

router.get('/export', async (req, res) => {
  try {
    const range = String(req.query.range || 'all').toLowerCase();
    const now = new Date();
    let start: Date | undefined;

    if (range === 'week') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    } else if (range === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (range === 'year') {
      start = new Date(now.getFullYear(), 0, 1);
    }

    const cases = await prisma.case.findMany({
      where: start ? { createdAt: { gte: start } } : undefined,
      include: { reporter: true, clinicalEntries: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(cases.map(enrichCase));
  } catch (error) {
    sendError(res, error, 'Failed to export cases');
  }
});

// This must remain above /:id, otherwise "next-number" is interpreted as an id.
router.get('/next-number', async (_req, res) => {
  try {
    const year = new Date().getFullYear();
    const prefix = `PFA-${year}-`;
    const cases = await prisma.case.findMany({
      where: { caseNumber: { startsWith: prefix, mode: 'insensitive' } },
      select: { caseNumber: true },
    });
    const used = new Set(cases.map(item => item.caseNumber?.toUpperCase()));
    let sequence = 1;
    while (used.has(`${prefix}${String(sequence).padStart(3, '0')}`)) sequence += 1;
    res.json({ caseNumber: `${prefix}${String(sequence).padStart(3, '0')}` });
  } catch (error) {
    sendError(res, error, 'Failed to suggest a case number');
  }
});

router.post('/:id/qr', async (req, res) => {
  try {
    const existingCase = await prisma.case.findUnique({ where: { id: req.params.id } });
    if (!existingCase) {
      return res.status(404).json({ error: 'Case not found' });
    }
    if (existingCase.qrCodeDataUrl) {
      return res.json(enrichCase(existingCase));
    }
    const qrDataUrl = await generateCaseQr(existingCase.caseNumber, existingCase.id);
    if (!qrDataUrl) {
      return res.status(503).json({ error: 'QR generation service unavailable' });
    }
    const updated = await prisma.case.update({
      where: { id: existingCase.id },
      data: { qrCodeDataUrl: qrDataUrl },
    });
    res.json(enrichCase(updated));
  } catch (error) {
    sendError(res, error, 'Failed to generate QR code');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const caseItem = await prisma.case.findUnique({
      where: { id: req.params.id },
      include: { clinicalEntries: true, reporter: true },
    });
    if (caseItem) {
      res.json(enrichCase(caseItem));
    } else {
      res.status(404).json({ error: 'Case not found' });
    }
  } catch (error) {
    sendError(res, error, 'Failed to fetch case');
  }
});

router.post('/', parseOptionalCaseVideos, async (req, res) => {
  try {
    if (req.user?.role === 'Driver') {
      const driverPayload = buildDriverCasePayload(req.body, req.user.id);
      if ('error' in driverPayload) {
        return res.status(400).json({ error: driverPayload.error });
      }
      const existing = await prisma.case.findMany({
        where: {
          OR: [
            { caseNumber: { equals: driverPayload.caseNumber, mode: 'insensitive' } },
            { caseNumber: { startsWith: driverPayload.caseNumber.slice(0, 4), mode: 'insensitive' } },
          ],
        },
        select: { id: true, caseNumber: true },
      });
      const duplicate = findDuplicate(
        driverPayload.caseNumber,
        (existing ?? []).flatMap(item => (item.caseNumber ? [item.caseNumber] : []))
      );
      if (duplicate) return res.status(409).json({ error: 'Case number already exists' });

      const caseId = crypto.randomUUID();
      const created = await prisma.case.create({
        data: {
          id: caseId,
          caseNumber: driverPayload.caseNumber,
          ...driverPayload.data,
        },
      });
      return res.status(201).json(enrichCase(created));
    }

    const { caseNumber, ...caseData } = stripBiometricFields(sanitizeData(req.body));
    if (typeof caseNumber !== 'string' || !caseNumber.trim()) {
      return res.status(400).json({ error: 'Case number is required' });
    }
    const trimmedCaseNumber = caseNumber.trim();
    const existing = await prisma.case.findMany({
      where: {
        OR: [
          { caseNumber: { equals: trimmedCaseNumber, mode: 'insensitive' } },
          { caseNumber: { startsWith: trimmedCaseNumber.slice(0, 4), mode: 'insensitive' } },
        ],
      },
      select: { id: true, caseNumber: true },
    });
    const duplicate = findDuplicate(
      trimmedCaseNumber,
      (existing ?? []).flatMap(item => (item.caseNumber ? [item.caseNumber] : []))
    );
    if (duplicate) return res.status(409).json({ error: 'Case number already exists' });

    const files = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
    const noseFile = files.nose_video?.[0];
    const bodyFile = files.body_video?.[0];
    const isDog = isDogAnimalType(req.body);

    if ((noseFile || bodyFile) && !isDog) {
      return res.status(400).json({ error: 'Biometric enrollment is only available for dogs' });
    }

    const caseId = crypto.randomUUID();
    let biometricPatch: Record<string, any> = {};

    if (biometricsEnabled() && isDog && (noseFile || bodyFile)) {
      const reg = await registerDog(caseId, {
        noseVideo: toVideoInput(noseFile),
        bodyVideo: toVideoInput(bodyFile),
      });
      if (!reg.ok) {
        const failure = reg as { ok: false; error: string; streamErrors?: { nose?: string; body?: string } };
        return res.status(422).json({
          error: failure.error,
          errors: failure.streamErrors || {},
        });
      }
      const hasNoseVector = Boolean(reg.data.has_nose_stream);
      const hasBodyVector = Boolean(reg.data.has_body_stream);
      biometricPatch = {
        hasNoseVector,
        hasBodyVector,
        biometricStatus: hasNoseVector || hasBodyVector ? 'enrolled' : 'none',
        biometricMetadata: reg.data as any,
        biometricUpdatedAt: new Date(),
      };
    }

    const newCase = await prisma.case.create({
      data: {
        id: caseId,
        ...caseData,
        caseNumber: trimmedCaseNumber,
        ...biometricPatch,
      },
    });

    let finalCase = newCase;
    const qrDataUrl = await generateCaseQr(trimmedCaseNumber, caseId);
    if (qrDataUrl) {
      finalCase = await prisma.case.update({
        where: { id: caseId },
        data: { qrCodeDataUrl: qrDataUrl },
      });
    }

    res.status(201).json(enrichCase(finalCase));
  } catch (error: any) {
    if (error?.code === 'P2002') return res.status(409).json({ error: 'Case number already exists' });
    console.error(error);
    sendError(res, error, 'Failed to create case');
  }
});

router.patch('/:id', parseOptionalCaseVideos, async (req, res) => {
  try {
    const existingCase = await prisma.case.findUnique({ where: { id: req.params.id } });
    if (!existingCase) {
      return res.status(404).json({ error: 'Case not found' });
    }

    const data = stripBiometricFields(sanitizeData(req.body));
    if (data.caseNumber !== undefined) {
      if (typeof data.caseNumber !== 'string' || !data.caseNumber.trim()) {
        return res.status(400).json({ error: 'Case number is required' });
      }
      data.caseNumber = data.caseNumber.trim();
      const existing = await prisma.case.findMany({
        where: {
          OR: [
            { caseNumber: { equals: data.caseNumber, mode: 'insensitive' } },
            { caseNumber: { startsWith: data.caseNumber.slice(0, 4), mode: 'insensitive' } },
          ],
        },
        select: { id: true, caseNumber: true },
      });
      const duplicate = findDuplicate(
        data.caseNumber,
        (existing ?? []).filter(item => item.id !== req.params.id).flatMap(item => (item.caseNumber ? [item.caseNumber] : []))
      );
      if (duplicate) return res.status(409).json({ error: 'Case number already exists' });
    }

    const files = (req.files as Record<string, Express.Multer.File[]> | undefined) || {};
    const noseFile = files.nose_video?.[0];
    const bodyFile = files.body_video?.[0];
    const isDog = isDogAnimalType(req.body, existingCase.title);

    if ((noseFile || bodyFile) && !isDog) {
      return res.status(400).json({ error: 'Biometric enrollment is only available for dogs' });
    }

    let biometricPatch: Record<string, any> = {};

    if (biometricsEnabled() && isDog && (noseFile || bodyFile)) {
      const reuploadAllowed = computeReuploadAllowed(existingCase);
      if (
        (noseFile && existingCase.hasNoseVector && !reuploadAllowed) ||
        (bodyFile && existingCase.hasBodyVector && !reuploadAllowed)
      ) {
        return res.status(409).json({ error: 'vectors already stored' });
      }

      const reg = await registerDog(existingCase.id, {
        noseVideo: toVideoInput(noseFile),
        bodyVideo: toVideoInput(bodyFile),
      });
      if (!reg.ok) {
        const failure = reg as { ok: false; error: string; streamErrors?: { nose?: string; body?: string } };
        return res.status(422).json({
          error: failure.error,
          errors: failure.streamErrors || {},
        });
      }

      const nextHasNose = existingCase.hasNoseVector || Boolean(reg.data.has_nose_stream);
      const nextHasBody = existingCase.hasBodyVector || Boolean(reg.data.has_body_stream);
      biometricPatch = {
        hasNoseVector: nextHasNose,
        hasBodyVector: nextHasBody,
        biometricStatus: nextHasNose || nextHasBody ? 'enrolled' : 'none',
        biometricMetadata: reg.data as any,
        biometricUpdatedAt: new Date(),
      };
    }

    const intakeUpdate =
      existingCase.intakeStage === 'field_reported' &&
      (data.description !== undefined || req.body?.completeIntake === true || req.body?.intakeStage === 'complete')
        ? { intakeStage: 'complete' }
        : {};

    const updatedCase = await prisma.case.update({
      where: { id: req.params.id },
      data: {
        ...data,
        ...biometricPatch,
        ...intakeUpdate,
      },
    });
    res.json(enrichCase(updatedCase));
  } catch (error: any) {
    if (error?.code === 'P2002') return res.status(409).json({ error: 'Case number already exists' });
    sendError(res, error, 'Failed to update case');
  }
});

export default router;
