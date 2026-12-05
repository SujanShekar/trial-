import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import fs from 'fs';
import morgan from 'morgan';

// Route Imports
import authRoutes from './routes/auth.routes';
import animalRoutes from './routes/animal.routes';
import caseRoutes from './routes/case.routes';
import wildlifeRoutes from './routes/wildlife.routes';
import staffRoutes from './routes/staff.routes';
import inventoryRoutes from './routes/inventory.routes';
import medicalRoutes from './routes/medical.routes';
import donationRoutes from './routes/donation.routes';
import adoptionRoutes from './routes/adoption.routes';
import declarationRoutes from './routes/declaration.routes';
import userRoutes from './routes/user.routes';
import adminRoutes from './routes/admin.routes';
import abcRecordRoutes from './routes/abc-record.routes';
import createMiscRouter from './routes/misc.routes';
import biometricRoutes from './routes/biometrics.routes';
import publicCaseRoutes from './routes/publicCase.routes';
import { requireAuth } from './middleware/requireAuth';
import { requireRole } from './middleware/requireRole';

// Ensure uploads directory exists
const uploadsDir = path.join(process.cwd(), 'public', 'uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const app = express();

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

app.use(express.json());
app.use('/uploads', express.static(uploadsDir));
app.use('/api/uploads', express.static(uploadsDir));

// Configure Multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },

  filename: (req, file, cb) => {
    const uniqueSuffix =
      Date.now() + '-' + Math.round(Math.random() * 1e9);

    cb(
      null,
      uniqueSuffix + path.extname(file.originalname)
    );
  }
});

const upload = multer({ storage, limits: { fileSize: 300 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith('video/') || file.mimetype.startsWith('image/')) });

// --- API Routes ---
app.use('/api/auth', authRoutes);
app.use('/api/public/cases', publicCaseRoutes);
app.use('/api', requireAuth);
app.use('/api/animals', requireRole(['Admin', 'Doctor']), animalRoutes);
app.use(
  '/api/cases',
  (req, res, next) =>
    requireRole(
      req.method === 'POST' && req.path === '/'
        ? ['Admin', 'Doctor', 'Data Entry', 'Driver']
        : ['Admin', 'Doctor', 'Data Entry']
    )(req, res, next),
  caseRoutes
);
app.use('/api/wildlife', requireRole(['Admin', 'Doctor', 'Data Entry']), wildlifeRoutes);
app.use('/api/staff', (req, res, next) =>
  requireRole(req.method === 'GET' ? ['Admin', 'Doctor'] : ['Admin'])(req, res, next),
  staffRoutes
);
app.use('/api/inventory', inventoryRoutes);
app.use('/api', medicalRoutes);
app.use('/api/donations', requireRole(['Admin']), donationRoutes);
app.use('/api/adoptions', requireRole(['Admin', 'Doctor']), adoptionRoutes);
app.use('/api/declarations', requireRole(['Admin', 'Data Entry']), declarationRoutes);
app.use('/api/abc-records', requireRole(['Admin', 'Doctor', 'Data Entry']), abcRecordRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', requireRole(['Admin']), adminRoutes);
app.use('/api/biometrics', biometricRoutes);
app.use('/api', createMiscRouter(upload));

export default app;
