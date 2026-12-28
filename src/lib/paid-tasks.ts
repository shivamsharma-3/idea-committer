import { levels } from './purchase-evidence';

export { buyerTask } from './problem-discovery';
const base = 'https://codecanyon.net/popular_item/by_category?category=';
type Sale = {
  id: string;
  name: string;
  vendor: string;
  sales: number;
  url: string;
  source: string;
  task: string;
};
export function parseChart(html: string, source: string) {
  const matches: Sale[] = [];
  const cards = html.split('data-favorites-loader-target="item"').slice(1);
  for (const c of cards) {
    const id = c.match(/^\s*data-item-id="(\d+)"/)?.[1];
    const price = Number(c.match(/data-price="([\d.]+)"/)?.[1]);
    const url = c.match(/href="(https:\/\/codecanyon\.net\/item\/[\w-]+\/\d+)"/)?.[1];
    const count = c.match(
      /class="shared-item_cards-sales_component__root">\s*([1-9]\d*(?:,\d{3})*) Sales?\s*<\/div>/i,
    )?.[1];
    const sales = Number(count?.replaceAll(',', ''));
    const meta = c.match(
      /itemId&quot;:(\d+),&quot;itemName&quot;:&quot;([^&]+)&quot;,&quot;itemBrand&quot;:&quot;([\w-]+)&quot;/,
    );
    if (
      !id ||
      !url?.endsWith('/' + id) ||
      !meta ||
      meta[1] !== id ||
      !(price > 0) ||
      !Number.isSafeInteger(sales)
    )
      continue;
    const name = meta[2]!.replace(/\\u0026/g, '&');
    if (
      /bundle|suite|multi.purpose|all.in.one|addon|add-on|extension|template|integration|theme|neuro|github/i.test(
        name,
      )
    )
      continue;
    // Chart listings are context only. No account-level proof is available.
    if (name.length > 4)
      matches.push({
        id,
        name,
        vendor: meta[3]!.toLowerCase(),
        url,
        source,
        sales,
        task: name,
      });
  }
  return { cards: cards.length, matches };
}
export async function scanCharts(read: (url: string) => Promise<string>, warnings: string[]) {
  const items = new Map<string, Sale>();
  let cards = 0;
  for (const cat of [
    'wordpress/ecommerce/woocommerce',
    'wordpress/forms',
    'wordpress/calendars',
    'wordpress/interface-elements',
    'wordpress/galleries',
    'wordpress',
  ]) {
    const source = base + cat;
    try {
      const data = parseChart(await read(source), source);
      if (!data.cards) throw Error();
      cards += data.cards;
      for (const item of data.matches) if (!items.has(item.id)) items.set(item.id, item);
    } catch (e) {
      warnings.push('Unavailable sales chart ' + cat);
      if (e instanceof Error && /^(403|429)$/.test(e.message)) break;
    }
  }
  const groups = new Map<string, Sale[]>();
  for (const item of items.values())
    groups.set(item.task, [...(groups.get(item.task) ?? []), item]);
  const offers = [...groups]
    .map(([task, rows]) => {
      const sellers = new Set(rows.map((i) => i.vendor)).size;
      return {
        task,
        rows,
        sellers,
        sales: rows.reduce((n, i) => n + i.sales, 0),
        level: levels[1],
      };
    })
    .sort((a, b) => b.sellers - a.sellers || b.sales - a.sales || a.task.localeCompare(b.task));
  if (cards && !offers.length) warnings.push('No qualifying software listings');
  return { cards, offers };
}
