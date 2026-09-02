import { prisma } from './prisma';

/**
 * First-party funnel events only. PART 10 metrics are all derivable from
 * these plus the sprint tables, which keeps us off third-party analytics and
 * consistent with "no data selling".
 */
export type AnalyticsName =
  | 'l1_score_created'
  | 'l1_followup_submitted'
  | 'l1_cta_clicked'
  | 'l2_register_requested'
  | 'l2_magic_link_used'
  | 'l2_setup_started'
  | 'l2_setup_step_completed'
  | 'l2_sprint_launched'
  | 'plan_requested'
  | 'plan_generated'
  | 'plan_failed'
  | 'task_proof_submitted'
  | 'task_proof_reviewed'
  | 'task_stuck'
  | 'task_skip_requested'
  | 'task_disputed'
  | 'sprint_failed'
  | 'sprint_quit_undone'
  | 'sprint_paused'
  | 'sprint_resumed'
  | 'checkin_sent'
  | 'checkin_responded'
  | 'checkin_missed'
  | 'coach_rated'
  | 'sprint_dormant'
  | 'sprint_reactivated'
  | 'sprint_quit'
  | 'sprint_completed'
  | 'summary_viewed'
  | 'report_downloaded'
  | 'smoke_test_answered'
  | 'safety_incident';

export async function track(
  name: AnalyticsName,
  data: {
    sessionId?: string | null;
    userId?: string | null;
    sprintId?: string | null;
    props?: Record<string, unknown>;
  } = {},
): Promise<void> {
  try {
    await prisma.analyticsEvent.create({
      data: {
        name,
        sessionId: data.sessionId ?? null,
        userId: data.userId ?? null,
        sprintId: data.sprintId ?? null,
        props: (data.props ?? {}) as object,
      },
    });
  } catch {
    // Analytics must never break a user-facing request.
  }
}
