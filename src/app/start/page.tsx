import { redirect } from 'next/navigation';

/** v2.1 renamed this to /register. Kept so existing links keep working. */
export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{ score?: string }>;
}) {
  const { score } = await searchParams;
  redirect(score ? `/register?score=${encodeURIComponent(score)}` : '/register');
}
