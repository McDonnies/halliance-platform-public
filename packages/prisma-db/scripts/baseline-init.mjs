import { runPrisma } from './run-prisma.mjs';

const args = [
  'migrate',
  'resolve',
  '--applied',
  '20260512000000_init_sales_helper',
  '--schema',
  'schemas/hs-openai-sales-helper/schema.prisma',
];

const result = runPrisma(args, {
  stdio: 'pipe',
});

const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;

if (typeof result.status === 'number' && result.status === 0) {
  process.stdout.write(output);
  process.exit(0);
}

if (output.includes('P3008')) {
  process.stdout.write(output);
  process.stdout.write('\nInitial migration is already marked as applied.\n');
  process.exit(0);
}

if (output) {
  process.stderr.write(output);
}

process.exit(typeof result.status === 'number' ? result.status : 1);
