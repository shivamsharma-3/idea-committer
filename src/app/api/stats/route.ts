import { handler, ok } from '@/lib/api';
import { loadStats } from '@/lib/stats';

export const runtime = 'nodejs';
// Build-time counts can refer to a different database from the running server.
export const dynamic = 'force-dynamic';

export const GET = handler(async () => ok(await loadStats()));
