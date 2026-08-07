import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return {};
  }

  const entries = {};
  const raw = readFileSync(filePath, 'utf8');

  for (const rawLine of raw.split(/\r?\n/u)) {
    const line = rawLine.trim();

    if (!line || line.startsWith('#')) {
      continue;
    }

    const equalsIndex = line.indexOf('=');

    if (equalsIndex <= 0) {
      continue;
    }

    const key = line.slice(0, equalsIndex).trim();
    let value = line.slice(equalsIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    entries[key] = value;
  }

  return entries;
}

export const packageRoot = path.resolve(__dirname, '..');
export const repoRoot = path.resolve(packageRoot, '..', '..');

const envFilePaths = [
  path.join(repoRoot, '.env'),
  path.join(repoRoot, 'apps', 'hs-openai-sales-helper', '.env'),
];

export function getPrismaEnv() {
  return envFilePaths.reduce((mergedEnv, envFilePath) => {
    return {
      ...mergedEnv,
      ...parseDotEnvFile(envFilePath),
    };
  }, {});
}

export function runPrisma(args, options = {}) {
  const prismaBin = require.resolve('prisma/build/index.js');

  return spawnSync(process.execPath, [prismaBin, ...args], {
    cwd: packageRoot,
    env: {
      ...getPrismaEnv(),
      ...process.env,
    },
    stdio: options.stdio ?? 'inherit',
    encoding: options.encoding ?? 'utf8',
  });
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const result = runPrisma(process.argv.slice(2));

  if (typeof result.status === 'number') {
    process.exit(result.status);
  }

  process.exit(1);
}
