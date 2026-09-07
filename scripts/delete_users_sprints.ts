import { loadEnvConfig } from '@next/env';
import { PrismaClient } from '@prisma/client';

loadEnvConfig(process.cwd());

async function wipeDb(dbUrl: string, name: string) {
  console.log(`Connecting to ${name}... (${dbUrl.split('@')[1] || dbUrl})`);
  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: dbUrl,
      },
    },
  });

  try {
    const initialUsers = await prisma.user.count();
    const initialSprints = await prisma.sprint.count();

    console.log(`[${name}] Found ${initialUsers} users and ${initialSprints} sprints.`);

    if (initialUsers > 0 || initialSprints > 0) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE "User", "Sprint" CASCADE;`);
      console.log(`[${name}] Truncated "User" and "Sprint" tables.`);
    }

    const remainingUsers = await prisma.user.count();
    const remainingSprints = await prisma.sprint.count();

    console.log(`[${name}] Deletion complete. Remaining users: ${remainingUsers}, Remaining sprints: ${remainingSprints}`);
  } catch (err: any) {
    console.log(`[${name}] Could not wipe database: ${err.message}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const envLocalDbUrl = process.env.DATABASE_URL;
  const neonDbUrl = process.env.NEON_DATABASE_URL;

  const urlsToTry: Array<{ name: string; url?: string }> = [
    { name: 'DATABASE_URL (.env.local / env)', url: envLocalDbUrl },
    { name: 'NEON_DATABASE_URL', url: neonDbUrl },
  ];

  const tested = new Set<string>();

  for (const item of urlsToTry) {
    if (item.url && !tested.has(item.url)) {
      tested.add(item.url);
      await wipeDb(item.url, item.name);
    }
  }
}

main().catch(console.error);
