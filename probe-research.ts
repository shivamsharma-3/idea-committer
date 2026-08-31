import { runDailyResearch } from './src/lib/research';

async function main() {
  const started = Date.now();
  const r = await runDailyResearch();
  console.log(`\n=== ${((Date.now() - started) / 1000).toFixed(0)}s ===`);
  console.log(`surveyed=${r.surveyed}  cut=${r.cut}  duplicates=${r.duplicates}  published=${r.published}`);
  if (r.error) console.log('note:', r.error);

  console.log('\n--- CUT BY THE SCEPTIC ---');
  for (const c of r.cuts) console.log(`x ${c.name}\n    ${c.reason}`);

  console.log('\n--- PUBLISHED ---');
  for (const n of r.publishedNames) console.log(`+ ${n}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
