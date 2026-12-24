import { CampaignNav } from '@/components/get-users/campaign-nav';
import { DraftEditor } from '@/components/get-users/draft-editor';
import type { Metadata } from 'next';
import Link from 'next/link';
import { MessageSquare, Mail, Linkedin, ArrowLeft } from 'lucide-react';
import { CampaignStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { CopyButton } from '@/components/ui/copy-button';
import type { Positioning } from '@/lib/acquire/diagnose';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Outreach messages',
  robots: { index: false, follow: false },
};

/**
 * All copyable positioning blocks in one place.
 *
 * Lives separately from the readout so the readout stays short, and so
 * the user can return here on Day 3 when they are about to send messages
 * without re-reading the full diagnosis.
 *
 * This page is server-rendered. CopyButton is a thin client island
 * imported from src/components/ui/copy-button.tsx.
 */
export default async function MessagingPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string }>;
}) {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Shell>
        <p className="eyebrow">Outreach messages</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          You need an account first.
        </h1>
        <Link href="/register?intent=get-users" className="link mt-6 inline-block text-[0.9375rem]">
          Get a sign-in link
        </Link>
      </Shell>
    );
  }

  const campaign = await prisma.campaign.findFirst({
    where: { userId: user.id, status: { in: [CampaignStatus.DRAFT, CampaignStatus.ACTIVE] } },
    orderBy: { createdAt: 'desc' },
    select: {
      positioning: true,
      audience: true,
      problem: true,
      product: true,
      prospects: {
        where: { stage: { not: 'DEAD' } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, stage: true, note: true },
      },
    },
  });

  if (!campaign) {
    return (
      <Shell>
        <nav className="mb-8">
          <Link
            href="/get-users/dashboard"
            className="link inline-flex items-center gap-1.5 text-[0.875rem]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to this week
          </Link>
        </nav>
        <p className="eyebrow">Outreach messages</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          No campaign yet.
        </h1>
        <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Answer the seven questions and your outreach messages will be written from your audience
          and their problem.
        </p>
        <Link href="/get-users?start=1" className="link mt-6 inline-block text-[0.9375rem]">
          Get started
        </Link>
      </Shell>
    );
  }

  // Parse positioning from the JSON field — it may be empty if generation failed.
  const raw = campaign.positioning as Record<string, unknown>;
  const hasPositioning =
    raw && typeof raw === 'object' && typeof raw.oneLiner === 'string' && raw.oneLiner.length > 0;

  const pos = hasPositioning ? (raw as unknown as Positioning) : null;

  return (
    <Shell>
      <CampaignNav current="messaging" />
      <p className="eyebrow">Outreach drafts</p>
      <h1 className="display mt-3 text-4xl sm:text-5xl">Start a conversation</h1>
      <p className="mt-3 text-muted-foreground">
        Edit and copy a message. You decide where to send it, then update the person’s stage.
      </p>
      <DraftEditor
        people={campaign.prospects}
        selected={(await searchParams).person}
        problem={campaign.problem}
        product={campaign.product}
        audience={campaign.audience}
      />
      {pos && (
        <div className="mt-10 space-y-10">
          {/* ---- Core positioning ----------------------------------------- */}
          <section>
            <SectionLabel>Core positioning</SectionLabel>
            <div className="mt-4 grid gap-3">
              <CopyBlock label="One-liner" content={pos.oneLiner} large />
              <CopyBlock label="Landing page headline" content={pos.headline} large />
              <CopyBlock label="Short explanation" content={pos.explanation} />
            </div>
          </section>

          {/* ---- Direct outreach ------------------------------------------ */}
          <section className="border-t pt-8">
            <SectionLabel>Direct outreach</SectionLabel>
            <p className="mt-1.5 max-w-[60ch] text-[0.875rem] leading-relaxed text-muted-foreground">
              Use one per channel. Do not send all three to the same person.
            </p>
            <div className="mt-4 grid gap-3">
              <CopyBlock
                label="Direct message (DM)"
                content={pos.dm}
                icon={MessageSquare}
                note="Ask a workflow question — do not pitch."
              />
              <CopyBlock
                label="Cold email"
                content={pos.email}
                icon={Mail}
                note="Subject line is on the first line."
              />
              <CopyBlock
                label="LinkedIn post"
                content={pos.linkedinPost}
                icon={Linkedin}
                note="About the problem, not the launch."
              />
            </div>
          </section>

          {/* ---- Community reply ------------------------------------------ */}
          <section className="border-t pt-8">
            <SectionLabel>Community reply</SectionLabel>
            <p className="mt-1.5 max-w-[60ch] text-[0.875rem] leading-relaxed text-muted-foreground">
              For Reddit, Discord, or Slack threads where someone describes the problem. Ask a
              genuine question — do not pitch your product.
            </p>
            <div className="mt-4">
              <CopyBlock label="Reddit / community reply" content={pos.redditReply} />
            </div>
          </section>
        </div>
      )}

      {/* ---- Footer nav --------------------------------------------------- */}
      <div className="mt-12 border-t pt-6 flex flex-wrap items-center gap-4 text-[0.875rem]">
        <Link href="/get-users/plan" className="link">
          View 7-day schedule
        </Link>
        <span className="text-muted-foreground">·</span>
        <Link href="/get-users/people" className="link">
          Your list of people
        </Link>
        <span className="text-muted-foreground">·</span>
        <Link href="/get-users/dashboard" className="link">
          This week
        </Link>
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Sub-components (server-side only)
// ---------------------------------------------------------------------------

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
      {children}
    </span>
  );
}

function CopyBlock({
  label,
  content,
  large = false,
  icon: Icon,
  note,
}: {
  label: string;
  content: string;
  large?: boolean;
  icon?: React.ComponentType<{ className?: string }>;
  note?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5 transition-colors hover:border-border/80">
      <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
          <span className="font-mono text-[0.625rem] sm:text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold truncate">
            {label}
          </span>
          {note && (
            <span className="hidden sm:inline font-mono text-[0.625rem] text-muted-foreground truncate">
              — {note}
            </span>
          )}
        </div>
        <CopyButton text={content} />
      </div>
      <p
        className={`mt-3 whitespace-pre-line leading-relaxed text-foreground ${
          large ? 'text-[1rem] sm:text-[1.0625rem] font-medium' : 'text-[0.875rem]'
        }`}
      >
        {content}
      </p>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-measure px-5 pt-6 pb-16 [overflow-wrap:anywhere]">
      {children}
    </div>
  );
}
