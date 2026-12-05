import { Router } from 'express';
import { prisma } from '../db';
import { sendError } from '../utils';
import { requireRole } from '../middleware/requireRole';
import { acquireCaseNumberLock, getNextCaseNumber } from '../lib/caseNumber';

const router = Router();
const ALLOWED_ANIMAL_TYPES = new Set(['Dog', 'Cat', 'Cow', 'Other']);

const cleanText = (val: unknown, maxLen: number): string =>
  typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

function parseRescuedAt(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}$/.test(trimmed)
    ? trimmed.replace(/\s+/, 'T')
    : trimmed;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseFieldReportBody(body: any) {
  const rescuedAt = parseRescuedAt(body?.rescuedAt);
  const rescueArea = cleanText(body?.rescueArea, 120);
  const address = cleanText(body?.address, 300);
  const reporterName = cleanText(body?.reporterName, 120);
  const reporterPhone = cleanText(body?.reporterPhone, 20).replace(/\D/g, '');
  const reporterAddress = cleanText(body?.reporterAddress, 300);
  const animalType = cleanText(body?.animalType, 32);
  const customAnimalType = cleanText(body?.customAnimalType, 80);

  if (
    !rescuedAt ||
    !rescueArea ||
    !address ||
    !reporterName ||
    !reporterAddress ||
    !ALLOWED_ANIMAL_TYPES.has(animalType) ||
    (animalType === 'Other' && !customAnimalType)
  ) {
    return { error: 'All rescue fields are required' } as const;
  }

  if (!/^[0-9]\d{9}$/.test(reporterPhone)) {
    return { error: 'Reporter phone number must be a valid 10-digit number' } as const;
  }

  return {
    data: {
      rescuedAt,
      rescueArea,
      address,
      reporterName,
      reporterPhone,
      reporterAddress,
      animalType,
      customAnimalType: animalType === 'Other' ? customAnimalType : null,
    },
  } as const;
}

// Driver-only submission endpoint
router.post('/', requireRole(['Driver']), async (req, res) => {
  try {
    const parsed = parseFieldReportBody(req.body);
    if ('error' in parsed) {
      return res.status(400).json({ error: parsed.error });
    }

    const submittedById = req.user?.id || null;
    const maxAttempts = 5;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const created = await prisma.$transaction(async tx => {
          const year = new Date().getFullYear();
          await acquireCaseNumberLock(tx, year);
          const caseNumber = await getNextCaseNumber(tx, year);
          return tx.fieldReport.create({
            data: {
              caseNumber,
              ...parsed.data,
              submittedById,
            },
          });
        });
        return res.status(201).json(created);
      } catch (err: any) {
        if (err?.code === 'P2002' && attempt < maxAttempts - 1) {
          continue;
        }
        throw err;
      }
    }

    return res.status(409).json({ error: 'Could not allocate a unique case number. Please try again.' });
  } catch (error) {
    sendError(res, error, 'Failed to create field report');
  }
});

// Staff-only routes (Admin, Doctor, Data Entry)
router.get('/count', requireRole(['Admin', 'Doctor', 'Data Entry']), async (_req, res) => {
  try {
    const count = await prisma.fieldReport.count();
    res.json({ count });
  } catch (error) {
    sendError(res, error, 'Failed to count field reports');
  }
});

router.get('/', requireRole(['Admin', 'Doctor', 'Data Entry']), async (_req, res) => {
  try {
    const reports = await prisma.fieldReport.findMany({
      include: {
        submittedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(reports);
  } catch (error) {
    sendError(res, error, 'Failed to fetch field reports');
  }
});

router.get('/:id', requireRole(['Admin', 'Doctor', 'Data Entry']), async (req, res) => {
  try {
    const report = await prisma.fieldReport.findUnique({
      where: { id: req.params.id },
      include: {
        submittedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });
    if (!report) return res.status(404).json({ error: 'Field report not found' });
    res.json(report);
  } catch (error) {
    sendError(res, error, 'Failed to fetch field report');
  }
});

router.delete('/:id', requireRole(['Admin', 'Doctor']), async (req, res) => {
  try {
    const existing = await prisma.fieldReport.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Field report not found' });
    await prisma.fieldReport.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (error) {
    sendError(res, error, 'Failed to discard field report');
  }
});

export default router;
