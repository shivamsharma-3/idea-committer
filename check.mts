import { PrismaClient } from '@prisma/client';
const db = new PrismaClient({ datasources: { db: { url: process.env.NEON_DATABASE_URL! } } });
console.log('total   :', await db.ideaLibrary.count());
console.log('active  :', await db.ideaLibrary.count({ where: { isActive: true } }));
console.log('inactive:', await db.ideaLibrary.count({ where: { isActive: false } }));
await db.$disconnect();
