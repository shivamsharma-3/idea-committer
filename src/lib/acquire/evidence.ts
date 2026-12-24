// Keep the browser preview and the API in sync. No proof links are fetched.
type Rule = { type: string; count?: number; value?: string };
export function reviewEvidence(kind: string, checks: unknown, content: string) {
  const rules: Rule[] = Array.isArray(checks) ? [...checks] : [];
  const links = new Set<string>();
  for (const token of content.match(/https?:\/\/[^\s<>"']+/gi) ?? []) {
    try {
      const url = new URL(token.replace(/[.,;:!)\]]+$/, ''));
      if (!url.hostname.includes('.') || url.username || url.password) continue;
      url.hash = '';
      links.add(url.href);
    } catch {
      continue;
    }
  }
  const manual =
    kind !== 'DOCUMENT' || !rules.length || rules.some((rule) => rule.type === 'url_resolves');
  if (kind === 'URL' && !rules.some((rule) => rule.type === 'url_resolves'))
    rules.push({ type: 'url_resolves' });
  if (!rules.length) rules.push({ type: 'min_words', count: 5 });
  const results = rules.map(({ type, count = 1, value }) => {
    let actual = 0;
    let label = '';
    switch (type) {
      case 'min_urls':
      case 'url_resolves':
        actual = links.size;
        label = 'distinct links';
        break;
      case 'urls_on_host': {
        const host = (value ?? '')
          .toLowerCase()
          .trim()
          .replace(/^https?:\/\//, '')
          .split('/')[0]!
          .replace(/^www\./, '');
        actual = [...links].filter((link) => {
          const name = new URL(link).hostname;
          return name === host || name.endsWith('.' + host);
        }).length;
        label = 'links on ' + host;
        break;
      }
      case 'min_words':
        actual = content.match(/\S+/g)?.length ?? 0;
        label = 'words';
        break;
      default:
        return { passed: false, text: 'Unsupported check. Reload the plan.' };
    }
    return { passed: actual >= count, text: `${actual} / ${count} ${label}` };
  });
  return { manual, results };
}
