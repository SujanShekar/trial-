import { Router } from 'express';
import { prisma } from '../db';
import { sendError } from '../utils';

const router = Router();

/**
 * Remove reporter PII lines (name, phone, address) appended to case descriptions.
 */
export const sanitizePublicDescription = (raw?: string | null): string => {
  if (!raw) return '';
  return raw
    .split(/\r?\n/)
    .filter(line => !/^\s*Reporter(\s+Address)?\s*:/i.test(line))
    .join('\n')
    .trim();
};

router.get('/:caseNumber', async (req, res) => {
  try {
    const caseNumber = String(req.params.caseNumber || '').trim();
    if (!caseNumber) {
      return res.status(400).json({ error: 'Case number is required' });
    }

    const record = await prisma.case.findFirst({
      where: { caseNumber: { equals: caseNumber, mode: 'insensitive' } },
      select: {
        caseNumber: true,
        title: true,
        description: true,
        location: true,
        status: true,
        imageUrl: true,
        createdAt: true,
      },
    });

    if (!record) {
      return res.status(404).json({ error: 'Case not found' });
    }

    res.json({
      caseNumber: record.caseNumber,
      title: record.title,
      status: record.status,
      location: record.location,
      imageUrl: record.imageUrl ?? null,
      date: record.createdAt ? new Date(record.createdAt).toISOString().slice(0, 10) : null,
      description: sanitizePublicDescription(record.description),
    });
  } catch (error) {
    sendError(res, error, 'Failed to fetch public case details');
  }
});

export default router;
