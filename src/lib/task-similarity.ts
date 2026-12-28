import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export type Vectors = Map<string, number[]>;
export function embedLocal(tasks: string[]): Vectors {
  const dir = path.join(process.cwd(), 'node_modules', '.offpaper-semantic');
  if (!existsSync(path.join(dir, 'model.onnx'))) throw Error('Local model unavailable');
  const win = process.platform === 'win32';
  const result = spawnSync(
    win ? 'py' : 'python3',
    [...(win ? ['-3.13'] : []), path.join(process.cwd(), 'scripts', 'local-embeddings.py')],
    {
      input: JSON.stringify(tasks),
      encoding: 'utf8',
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 16000000,
    },
  );
  if (result.status !== 0) throw Error('Encoder unavailable');
  const data: number[][] = JSON.parse(result.stdout);
  if (
    data.length !== tasks.length ||
    data.some((v) => v.length !== 384 || !v.every(Number.isFinite))
  )
    throw Error('Invalid vectors');
  return new Map(tasks.map((t, i) => [t, data[i]!]));
}

export function similarity(a: string, b: string, v: Vectors) {
  const left = v.get(a),
    right = v.get(b);
  if (!left || !right) return 0;
  return left.reduce((sum, n, i) => sum + n * right[i]!, 0);
}
const conflicts = [
  ['import', 'export'],
  ['increase', 'reduce'],
  ['send', 'receive'],
  ['add', 'remove'],
  ['buy', 'sell'],
  ['create', 'delete'],
  ['audio', 'video'],
  ['inbound', 'outbound'],
  ['install', 'uninstall'],
];
export function compatible(a: string, b: string, v: Vectors) {
  const x = a.toLowerCase().split(/\W+/),
    y = b.toLowerCase().split(/\W+/);
  if (
    conflicts.some(
      ([l, r]) => (x.includes(l!) && y.includes(r!)) || (x.includes(r!) && y.includes(l!)),
    )
  )
    return false;
  const score = similarity(a, b, v);
  // Demand a shared object for less certain pairs. Never bridge clusters via a single match.
  return (
    score >= 0.88 ||
    (score >= 0.77 && x.slice(1).some((t) => t.length >= 4 && y.slice(1).includes(t)))
  );
}
