import fs from 'fs';
import readline from 'readline';
import { prisma } from '../server/db';
import { deleteDogBiometrics } from '../server/services/biometrics';

if (typeof process.loadEnvFile === 'function' && fs.existsSync('.env')) {
  process.loadEnvFile();
}

const args = process.argv.slice(2);
const autoConfirm = args.includes('--yes');
const target = args.find(arg => !arg.startsWith('--'));

async function confirmPrompt(question: string): Promise<boolean> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question(question, answer => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes');
    });
  });
}

async function main() {
  if (!target) {
    console.error('Usage: npx tsx scripts/delete-case.ts <case-id-or-case-number> [--yes]');
    process.exit(1);
  }

  const record = await prisma.case.findFirst({
    where: { OR: [{ id: target }, { caseNumber: target }] },
    include: { _count: { select: { clinicalEntries: true } } },
  });

  if (!record) {
    console.error(`Case not found for id or caseNumber: ${target}`);
    process.exit(1);
  }

  console.log('The following case and dependent records will be permanently deleted:');
  console.log(`  ID               : ${record.id}`);
  console.log(`  Case Number      : ${record.caseNumber}`);
  console.log(`  Title            : ${record.title}`);
  console.log(`  Clinical Entries : ${record._count.clinicalEntries}`);
  console.log(`  Biometrics       : hasNoseVector=${record.hasNoseVector}, hasBodyVector=${record.hasBodyVector}`);

  if (!autoConfirm) {
    const ok = await confirmPrompt('Type "yes" to confirm deletion: ');
    if (!ok) {
      console.log('Aborted.');
      process.exit(0);
    }
  }

  await prisma.$transaction([
    prisma.clinicalEntry.deleteMany({ where: { caseId: record.id } }),
    prisma.case.delete({ where: { id: record.id } }),
  ]);
  console.log(`Deleted database record and ${record._count.clinicalEntries} clinical entry(ies).`);

  const bioRes = await deleteDogBiometrics(record.id);
  if (!bioRes.ok) {
    console.error(`Warning: DB row deleted, but Python biometric cleanup failed (${bioRes.status}): ${bioRes.error}`);
    process.exit(1);
  }
  console.log(`Deleted biometric gallery folder for case ${record.id} (status ${bioRes.status}).`);
}

main()
  .catch(err => {
    console.error('Failed to delete case:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
