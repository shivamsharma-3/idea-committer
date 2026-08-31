/**
 * A real generated task, shown as the dashboard renders it.
 *
 * This copy was produced by the live planner for a Notion template pack and
 * is reproduced unedited. It is labelled as an example rather than dressed up
 * as a screenshot of somebody's account, because no such account exists yet.
 */
export function SampleTask() {
  return (
    <figure className="cell">
      <div className="flex items-center justify-between border-b px-5 py-3">
        <span className="stat text-[0.75rem]">DAY 15 / 31</span>
        <span className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
          The Grind
        </span>
      </div>

      <div className="p-5">
        <h3 className="display-lower text-[1.25rem]">
          Deploy a simple HTML landing page with the purchased domain
        </h3>

        <dl className="mt-6 space-y-5">
          <div>
            <dt className="eyebrow">What done looks like</dt>
            <dd className="mt-2 text-[0.875rem] leading-relaxed">
              Live landing page accessible at the custom domain, displaying the hero section,
              headline, description and CTA button, with the email capture form storing
              submissions.
            </dd>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="eyebrow">Tool</dt>
              <dd className="mt-2 font-mono text-[0.8125rem]">
                GitHub Pages
                <span className="ml-2 text-muted-foreground">free</span>
              </dd>
            </div>
            <div>
              <dt className="eyebrow">Estimated</dt>
              <dd className="mt-2 font-mono text-[0.8125rem]">4 hours</dd>
            </div>
          </div>

          <div>
            <dt className="eyebrow">Proof accepted</dt>
            <dd className="mt-2 flex flex-wrap gap-2">
              {['Screenshot', 'Live URL', 'Recording'].map((kind) => (
                <span
                  key={kind}
                  className="border px-2 py-1 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground"
                >
                  {kind}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </div>

      <figcaption className="border-t px-5 py-3 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground">
        Example — produced by the planner, unedited
      </figcaption>
    </figure>
  );
}
