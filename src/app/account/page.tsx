import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { AccountActions } from '@/components/account-actions';
import { Button } from '@/components/ui/button';
export const metadata = { title: 'Account and privacy', robots: { index: false, follow: false } };
export default async function Account() {
  const user = await getCurrentUser();
  return (
    <div className="mx-auto max-w-[40rem] space-y-6 px-5 py-10 sm:py-16">
      <p className="eyebrow">Settings</p>
      <h1 className="display text-4xl sm:text-5xl">Account and privacy</h1>
      {user ? (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <Link className="link" href="/dashboard">
              My sprint
            </Link>
            <Link className="link" href="/notifications">
              Email preferences
            </Link>
          </div>
          <section className="rounded-xl border bg-card p-5">
            <h2 className="display text-2xl">Your data</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Signed in as <strong className="text-foreground">{user.email}</strong>. Your export
              can contain private proof, notes and prospect contact details. Save it on a device you
              trust.
            </p>
            <Button className="mt-4" variant="outline" asChild>
              <a download href="/api/account/export">
                Download my data (JSON)
              </a>
            </Button>
          </section>
          <AccountActions userId={user.id} />
        </>
      ) : (
        <section className="space-y-4">
          <p>Sign in to manage your sessions or download your data.</p>
          <Button asChild>
            <Link href="/register?intent=returning&to=%2Faccount">Sign in by email</Link>
          </Button>
        </section>
      )}
      <Link className="link inline-flex min-h-11 items-center" href="/privacy#measurement">
        Privacy and measurement settings
      </Link>
    </div>
  );
}
