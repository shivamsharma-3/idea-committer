// Generate only. Never connect to a datasource or apply SQL from this script.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const target = args[0];
if (args.length !== 1 || !/^(staging|qa_[a-f0-9]{16})$/.test(target)) {
  throw new Error('Expected staging or a disposable QA schema name');
}

// The offline Prisma datamodel diff needs syntactically valid settings only.
const unused = 'postgresql://offline@127.0.0.1:1/offline?schema=public';
const sql = execFileSync(
  process.execPath,
  [
    'node_modules/prisma/build/index.js',
    'migrate',
    'diff',
    '--from-empty',
    '--to-schema-datamodel',
    'prisma/schema.prisma',
    '--script',
  ],
  {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATABASE_URL: unused, DIRECT_URL: unused, CHECKPOINT_DISABLE: '1' },
  },
);
const statements = sql
  .replace(/^--.*$/gm, '')
  .split(';')
  .map((x) => x.trim())
  .filter(Boolean);
if (
  statements.shift() !== 'CREATE SCHEMA IF NOT EXISTS "public"' ||
  !statements.some((s) => s.startsWith('CREATE TABLE "User"')) ||
  !statements.every(
    (s) =>
      /^(CREATE (TYPE|TABLE|INDEX|UNIQUE INDEX)|ALTER TABLE) "/.test(s) &&
      !/"public"\.|"staging"\.|\b(DROP|TRUNCATE|INSERT|UPDATE\s+"|DELETE\s+FROM)\b/i.test(s),
  )
) {
  throw new Error('Review unexpected Prisma migration output');
}

// Refuse an existing schema. Keep all unqualified objects inside the new one.
process.stdout.write(
  [
    'BEGIN',
    'CREATE SCHEMA "' + target + '"',
    'SET LOCAL search_path TO "' + target + '"',
    ...statements,
    'COMMIT',
  ].join(';\n') + ';\n',
);
