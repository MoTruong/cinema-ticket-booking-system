import { execFileSync } from 'node:child_process';

const projectName = process.argv[2] ?? 'cinema-e2e';
const envFile = process.argv[3] ?? '.env.e2e';

const EXPECTED_INIT_JOBS = ['api-db-init', 'payment-db-init', 'notification-db-init'];
const EXPECTED_SERVICES = ['postgres', 'mailpit', 'api', 'payment', 'notification', 'web'];

const rawOutput = execFileSync(
  'docker',
  ['compose', '-p', projectName, '--env-file', envFile, 'ps', '-a', '--format', 'json'],
  { encoding: 'utf8' },
);

const containers = rawOutput
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const byService = new Map(containers.map((c) => [c.Service, c]));
const failures = [];

for (const job of EXPECTED_INIT_JOBS) {
  const c = byService.get(job);
  if (!c) {
    failures.push(`Missing init job: ${job}`);
    continue;
  }
  if (c.State !== 'exited' || c.ExitCode !== 0) {
    failures.push(
      `Init job ${job} expected exited(0), got state=${c.State} exitCode=${c.ExitCode}`,
    );
  } else {
    process.stdout.write(`[OK] Init job ${job}: exited (0)\n`);
  }
}

for (const svc of EXPECTED_SERVICES) {
  const c = byService.get(svc);
  if (!c) {
    failures.push(`Missing service: ${svc}`);
    continue;
  }
  if (c.State !== 'running' || c.Health !== 'healthy') {
    failures.push(
      `Service ${svc} expected running/healthy, got state=${c.State} health=${c.Health}`,
    );
  } else {
    process.stdout.write(`[OK] Service ${svc}: running (healthy)\n`);
  }
}

if (failures.length > 0) {
  process.stderr.write(`Compose E2E verification failed:\n- ${failures.join('\n- ')}\n`);
  process.exit(1);
}

process.stdout.write('All 3 init jobs (exit 0) and 6 services (healthy) verified.\n');
