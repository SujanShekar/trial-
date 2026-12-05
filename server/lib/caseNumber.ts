import { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../db';

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

const CASE_NUMBER_LOCK_NS = 2026001;

/**
 * Acquire a transaction-scoped PostgreSQL advisory lock so concurrent
 * case/field-report number allocations serialize cleanly.
 */
export async function acquireCaseNumberLock(tx: Prisma.TransactionClient, year = new Date().getFullYear()) {
  if (typeof (tx as any).$executeRaw === 'function') {
    await (tx as any).$executeRaw`SELECT pg_advisory_xact_lock(${CASE_NUMBER_LOCK_NS}::int4, ${year}::int4)`;
  }
}

/**
 * Compute the lowest unused `PFA-<year>-NNN` sequence across BOTH `cases` and `field_reports`
 * using case-insensitive comparison.
 */
export async function getNextCaseNumber(
  db: PrismaExecutor = prisma,
  year = new Date().getFullYear()
): Promise<string> {
  const prefix = `PFA-${year}-`;

  const [existingCases, existingReports] = await Promise.all([
    db.case.findMany({
      where: { caseNumber: { startsWith: prefix, mode: 'insensitive' } },
      select: { caseNumber: true },
    }),
    db.fieldReport.findMany({
      where: { caseNumber: { startsWith: prefix, mode: 'insensitive' } },
      select: { caseNumber: true },
    }),
  ]);

  const used = new Set<string>();
  for (const item of existingCases ?? []) {
    if (item.caseNumber) used.add(item.caseNumber.toUpperCase());
  }
  for (const item of existingReports ?? []) {
    if (item.caseNumber) used.add(item.caseNumber.toUpperCase());
  }

  let sequence = 1;
  while (used.has(`${prefix}${String(sequence).padStart(3, '0')}`)) {
    sequence += 1;
  }
  return `${prefix}${String(sequence).padStart(3, '0')}`;
}
