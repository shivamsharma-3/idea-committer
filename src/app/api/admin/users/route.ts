import { fail, handler, ok, parseBody } from '@/lib/api';
import { filterSchema, loadPeople } from '@/lib/admin-people';
import { authorized, privateResponse } from '@/lib/admin-access';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  if (!(await authorized(req))) return fail(401, 'unauthorized', 'Admin only.');
  const params = new URL(req.url).searchParams;
  const parsed = filterSchema.safeParse({
    take: Number(params.get('limit') ?? 50),
    cursor: params.get('cursor'),
    filter: params.get('filter') ?? 'all',
    sort: params.get('sort') ?? 'newest',
  });
  if (!parsed.success) return fail(400, 'invalid_input', 'Check the limit, filter and cursor.');
  const { people, ...rest } = await loadPeople(parsed.data);
  return ok({ users: people, ...rest }, privateResponse);
});

// Keep email searches out of URLs, browser history and access logs.
export const POST = handler(async (req) => {
  if (!(await authorized(req))) return fail(401, 'unauthorized', 'Admin only.');
  const parsed = await parseBody(req, filterSchema);
  if (!parsed.ok) return parsed.response;
  return ok(await loadPeople(parsed.data), privateResponse);
});
