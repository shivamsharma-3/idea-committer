import { PrismaClient } from '@prisma/client';
import { privateStage, stageDatabaseOK } from './staging-policy.mjs';

if (
  (privateStage(process.env) || process.env.IDEA_PRIVATE_BUILD === '1') &&
  !stageDatabaseOK(process.env)
) {
  throw new Error('Staging database isolation check failed');
}

// Concurrent dashboard queries can otherwise fill the local server's entire
// connection budget. Respect an explicitly provisioned pool size.
function createClient() {
  const source = process.env.DATABASE_URL;
  const url = source ? new URL(source) : undefined;
  if (
    url &&
    ['postgres:', 'postgresql:'].includes(url.protocol) &&
    !url.searchParams.has('connection_limit')
  ) {
    url.searchParams.set('connection_limit', '5');
  }
  return new PrismaClient({
    datasourceUrl: url?.href,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

// Next can load the server library in multiple route bundles in one process.
const runtime = globalThis as typeof globalThis & { ideaCommitterDb?: PrismaClient };
export const prisma = (runtime.ideaCommitterDb ??= createClient());
