// Output summary counts only. --env compares injected app settings in an isolated build.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const env = Object.create(null);
const injected = process.argv[2] === '--env';
if (injected) Object.assign(env, process.env);
for (const name of injected ? [] : ['.env', '.env.local']) {
  const file = join(root, name);
  if (existsSync(file)) Object.assign(env, parseEnv(readFileSync(file, 'utf8')));
}
const secrets = Object.entries(env)
  .filter(
    ([name, value]) =>
      !name.startsWith('NEXT_PUBLIC_') &&
      /(TOKEN|PASSWORD|SECRET|API_KEY|DATABASE_URL|DIRECT_URL|PRIVATE_KEY|STAGING_ACCESS_KEY|STAGING_TESTERS|SAFETY_ALERT_EMAILS)/i.test(
        name,
      ) &&
      value.length >= 8,
  )
  .map(([, value]) => value);

let checked = 0,
  matches = 0,
  maps = 0;
function inspect(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) inspect(path);
    if (!entry.isFile()) continue;
    checked++;
    if (entry.name.endsWith('.map')) maps++;
    const bytes = readFileSync(path);
    if (secrets.some((value) => bytes.includes(value))) matches++;
  }
}
const build = join(root, '.next', 'static');
if (!existsSync(build) || !secrets.length) {
  console.error('Local build or comparison values unavailable. Check incomplete.');
  process.exit(2);
}
inspect(build);
if (!checked) process.exit(2);
if (existsSync(join(root, 'public'))) inspect(join(root, 'public'));
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages;
const packages = Object.entries(lock)
  .filter(([name, pkg]) => name && !pkg.link)
  .map(([, pkg]) => pkg);
const missingIntegrity = packages.filter((pkg) => !pkg.integrity).length;
const nonHttps = packages.filter(
  (pkg) => pkg.resolved && !pkg.resolved.startsWith('https://'),
).length;
console.log({ checked, matches, maps, packages: packages.length, missingIntegrity, nonHttps });
if (matches || maps || missingIntegrity || nonHttps) process.exitCode = 1;
