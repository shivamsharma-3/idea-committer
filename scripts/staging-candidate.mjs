// Build the exact source set for a direct preview upload. No remote or VCS operations.
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixed = [
  '.eslintrc.json',
  'next.config.mjs',
  'package.json',
  'package-lock.json',
  'postcss.config.mjs',
  'tailwind.config.ts',
  'tsconfig.json',
  'vercel.json',
  'prisma/schema.prisma',
  'scripts/launch-check.mjs',
  'scripts/check-public-assets.mjs',
];
function regular(path, directory) {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink() || !(directory ? stat.isDirectory() : stat.isFile()))
    throw new Error('Unexpected path in staging sources');
}

function collect(folder) {
  regular(join(root, folder), true);
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    const name = folder + '/' + entry.name;
    if (entry.name.startsWith('.') || entry.isSymbolicLink())
      throw new Error('Review hidden or linked staging input');
    if (entry.isDirectory()) collect(name);
    else if (
      entry.isFile() &&
      /\.(tsx?|mjs|css|svg)$/.test(entry.name) &&
      !/\.(spec|test)\./.test(entry.name)
    )
      fixed.push(name);
    else throw new Error('Review unexpected source type before staging');
  }
}
collect('src');
for (const folder of ['prisma', 'scripts']) regular(join(root, folder), true);

const privateValues = [];
for (const file of ['.env', '.env.local']) {
  const path = join(root, file);
  if (!existsSync(path)) continue;
  regular(path, false);
  for (const [key, value] of Object.entries(parseEnv(readFileSync(path, 'utf8')))) {
    if (
      value.length >= 8 &&
      /TOKEN|PASSWORD|SECRET|API_KEY|DATABASE_URL|DIRECT_URL|PRIVATE_KEY|STAGING_ACCESS_KEY|STAGING_TESTERS|SAFETY_ALERT_EMAILS/i.test(
        key,
      )
    )
      privateValues.push(value);
  }
}

const entries = new Map();
const digest = createHash('sha256');
for (const name of fixed.sort()) {
  const path = join(root, name);
  regular(path, false);
  let data = readFileSync(path);
  if (name === 'package-lock.json') {
    for (const [key, pkg] of Object.entries(JSON.parse(data).packages)) {
      if (!key) continue;
      if (!pkg.integrity || !pkg.resolved?.startsWith('https://registry.npmjs.org/'))
        throw new Error('Package source or integrity requires review');
    }
  }
  if (name === 'package.json') {
    const pkg = JSON.parse(data);
    delete pkg.prisma;
    pkg.scripts = {
      build:
        'node scripts/launch-check.mjs --staging && prisma generate && next build && node scripts/check-public-assets.mjs --env',
      start: 'next start',
    };
    data = Buffer.from(JSON.stringify(pkg, null, 2));
  }
  if (name === 'vercel.json') {
    data = Buffer.from(
      JSON.stringify({
        framework: 'nextjs',
        installCommand: 'npm ci --no-audit --no-fund',
        buildCommand: 'npm run build',
      }),
    );
  }
  if (name === 'next.config.mjs') {
    data = Buffer.from(
      "if (!privateStage(process.env)) throw new Error('Staging-only artifact');\n" +
        data.toString('utf8'),
    );
  }
  if (
    privateValues.some((value) => data.includes(value)) ||
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(data.toString('utf8'))
  )
    throw new Error('Potential credential in deployment input. No files exported.');
  entries.set(name, data);
  digest.update(name + '\0' + data.length + '\0').update(data);
}
const args = process.argv.slice(2);
if (args.length === 2 && args[0] === '--out') {
  const out = resolve(args[1]);
  // Exclusive creation means existing project files can never be overwritten.
  if (dirname(out) === root.slice(0, -1) && !out.split(/[\\/]/).pop().startsWith('.stage-'))
    throw new Error('Choose a new dedicated directory');
  mkdirSync(out, { mode: 0o700 });
  for (const [name, bytes] of entries) {
    const dest = join(out, name);
    mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
    writeFileSync(dest, bytes, { flag: 'wx', mode: 0o600 });
  }
} else if (args.length) throw new Error('Use no options for a dry run, or --out <new directory>');
console.log('Staging candidate', entries.size, 'files. SHA-256', digest.digest('hex'));
