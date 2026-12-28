// Fetch only fixed, integrity-checked model artifacts during build. No review text leaves the server.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const dest = new URL('../node_modules/.offpaper-semantic/', import.meta.url);
const base =
  'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/';
const files = {
  'onnx/model.onnx': '6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452',
  'tokenizer.json': 'be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037',
};
await mkdir(dest, { recursive: true });
for (const [key, hash] of Object.entries(files)) {
  const output = new URL(key.split('/').pop(), dest);
  const valid = (bytes) => createHash('sha256').update(bytes).digest('hex') === hash;
  if (await readFile(output).then(valid, () => false)) continue;
  const r = await fetch(base + key, { signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw Error('Encoder artifact unavailable ' + r.status);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (!valid(bytes)) throw Error('Encoder integrity mismatch');
  await writeFile(output, bytes);
}
console.log('Verified MiniLM model and tokenizer');
