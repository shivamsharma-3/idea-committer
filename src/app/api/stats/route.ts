import { handler, ok } from '@/lib/api';
import { loadStats } from '@/lib/stats';

export const runtime = 'nodejs';
export const revalidate = 300;

export const GET = handler(async () => ok(await loadStats()));
