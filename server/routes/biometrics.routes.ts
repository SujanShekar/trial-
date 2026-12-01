import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../db';
import { requireRole } from '../middleware/requireRole';
import { biometricHealth, identifyDog } from '../services/biometrics';

const router = Router();
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg', 'image/png'].includes(file.mimetype)),
});
const enabled = () => process.env.BIOMETRIC_ENABLED === 'true';

const isDogCase = (record: { title?: string | null }) =>
  String(record.title || '').trim().toLowerCase().startsWith('dog ');

router.get('/status', requireRole(['Admin']), async (_req, res) => {
  const groups = await prisma.case.groupBy({ by: ['biometricStatus'], _count: true });
  res.json({
    enabled: enabled(),
    serviceUp: await biometricHealth(),
    counts: Object.fromEntries(groups.map(group => [group.biometricStatus, group._count])),
  });
});

router.post(
  '/identify',
  requireRole(['Admin', 'Doctor', 'Data Entry']),
  (req, res, next) =>
    imageUpload.single('image')(req, res, error => {
      if (error) {
        return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
          error: error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 10MB or smaller' : 'A JPEG or PNG image is required',
        });
      }
      next();
    }),
  async (req, res) => {
    if (!req.file || !['image/jpeg', 'image/png'].includes(req.file.mimetype)) {
      return res.status(400).json({ error: 'A JPEG or PNG image is required' });
    }

    const modality = String(req.body?.modality || '').trim().toLowerCase();
    if (modality !== 'nose' && modality !== 'body') {
      return res.status(400).json({ error: "modality must be 'nose' or 'body'" });
    }

    const result = await identifyDog(req.file.buffer, req.file.mimetype, modality);
    if (!result.ok) {
      const failure = result as { ok: false; status: number; error: string };
      if (failure.status === 422) {
        return res.status(422).json({ error: failure.error || 'No nose detected in the image' });
      }
      return res.status(503).json({ error: 'Identification service is unavailable' });
    }

    const ids = [
      ...new Set(
        [result.data.top_match?.case_id, ...(result.data.candidates || []).map(candidate => candidate.case_id)].filter(
          Boolean
        ) as string[]
      ),
    ];

    const records = ids.length
      ? await prisma.case.findMany({
          where: { id: { in: ids } },
          include: { clinicalEntries: true, reporter: true },
        })
      : [];
    const lookup = new Map(records.filter(isDogCase).map(record => [record.id, record]));

    const filteredCandidates = (result.data.candidates || [])
      .filter(candidate => candidate.status !== 'UNKNOWN' && lookup.has(candidate.case_id))
      .slice(0, 3)
      .map(candidate => ({
        case: lookup.get(candidate.case_id),
        score: candidate.similarity_score,
        status: candidate.status,
      }));

    if (result.data.status === 'MATCH' && result.data.top_match && lookup.has(result.data.top_match.case_id)) {
      const top = lookup.get(result.data.top_match.case_id);
      return res.json({
        status: 'MATCH',
        topMatch: {
          case: top,
          score: result.data.top_match.similarity_score,
          rule: result.data.top_match.rule_applied,
        },
        candidates: filteredCandidates,
      });
    }

    if (result.data.status === 'LOW_CONFIDENCE' && filteredCandidates.length > 0) {
      return res.json({
        status: 'LOW_CONFIDENCE',
        topMatch: null,
        candidates: filteredCandidates,
      });
    }

    return res.json({ status: 'UNKNOWN', topMatch: null, candidates: [] });
  }
);

export default router;
