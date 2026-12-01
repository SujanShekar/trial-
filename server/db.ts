import fs from 'fs';
import { PrismaClient } from '@prisma/client';

if (typeof process.loadEnvFile === 'function' && fs.existsSync('.env')) {
  process.loadEnvFile();
}

export const prisma = new PrismaClient();
