// dev: starts functions and job-service as local Node processes
// with env vars pointing to Docker infrastructure services.
//
// Usage:
//   node --experimental-strip-types scripts/dev.ts
//   node --experimental-strip-types scripts/dev.ts --only=send-verification-link

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');
const { spawn } = require('child_process') as typeof import('child_process');

const ROOT: string = process.cwd();

// --- Load function manifest (produced by pnpm generate) ---

interface FunctionEntry {
  name: string;
  dir: string;
  port: number;
  taskIdentifier?: string;
}

interface FunctionsManifest {
  functions: FunctionEntry[];
}

function loadManifest(): FunctionsManifest {
  const manifestPath = path.resolve(ROOT, 'generated/functions-manifest.json');
  if (!fs.existsSync(manifestPath)) {
    console.error('generated/functions-manifest.json not found. Run `pnpm generate` first.');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
}

const manifest = loadManifest();

// --- Shared env vars for all processes ---

const sharedEnv: Record<string, string> = {
  ...process.env as Record<string, string>,
  NODE_ENV: 'development',
  LOG_LEVEL: 'info',
  // Postgres (matches docker-compose postgres service)
  PGHOST: 'localhost',
  PGPORT: '5432',
  PGUSER: 'postgres',
  PGPASSWORD: 'password',
  PGDATABASE: 'constructive',
  // GraphQL (matches docker-compose graphql-server on port 3002)
  GRAPHQL_URL: 'http://localhost:3002/graphql',
  META_GRAPHQL_URL: 'http://localhost:3002/graphql',
  GRAPHQL_API_NAME: 'private',
  DEFAULT_DATABASE_ID: 'dbe',
  // Mailpit SMTP (matches docker-compose mailpit on port 1025)
  MAILGUN_API_KEY: 'test-key',
  MAILGUN_KEY: 'test-key',
  MAILGUN_DOMAIN: 'mg.constructive.io',
  MAILGUN_FROM: 'no-reply@mg.constructive.io',
  MAILGUN_REPLY: 'info@mg.constructive.io',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  LOCAL_APP_PORT: '3000',
  SMS_PROVIDER: 'devsms',
  DEVSMS_BASE_URL: 'http://localhost:4000',
  SMS_SENDER_ID: 'Constructive',
  SEND_VERIFICATION_LINK_DRY_RUN: 'true',
  SEND_EMAIL_DRY_RUN: 'true',
};

// --- Process definitions (built from manifest) ---

interface ProcessDef {
  name: string;
  script: string;
  port: number;
}

const allProcesses: ProcessDef[] = [
  {
    name: 'job-service',
    script: path.resolve(ROOT, 'job/service/dist/run.js'),
    port: 8080,
  },
  ...manifest.functions.map((fn) => ({
    name: fn.name,
    script: path.resolve(ROOT, `generated/${fn.dir}/dist/index.js`),
    port: fn.port,
  })),
];

// --- CLI args ---

const args = process.argv.slice(2);
const onlyArg = args.find((a: string) => a.startsWith('--only='));
const onlyName: string | undefined = onlyArg?.split('=')[1];

// --- Job-service specific env (built from manifest) ---

function getJobServiceEnv(): Record<string, string> {
  const taskId = (fn: FunctionEntry): string => fn.taskIdentifier ?? fn.name;
  const gatewayMap: Record<string, string> = {};
  for (const fn of manifest.functions) {
    gatewayMap[taskId(fn)] = `http://localhost:${fn.port}`;
  }

  return {
    JOBS_SCHEMA: 'app_jobs',
    JOBS_SUPPORT_ANY: 'false',
    JOBS_SUPPORTED: manifest.functions.map(taskId).join(','),
    HOSTNAME: 'knative-job-service-local',
    INTERNAL_JOBS_CALLBACK_PORT: '8080',
    INTERNAL_JOBS_CALLBACK_URL: 'http://localhost:8080/callback',
    JOBS_CALLBACK_HOST: 'localhost',
    INTERNAL_GATEWAY_URL: `http://localhost:${manifest.functions[0]?.port || 8081}`,
    INTERNAL_GATEWAY_DEVELOPMENT_MAP: JSON.stringify(gatewayMap),
  };
}

// --- Main ---

const children: ReturnType<typeof spawn>[] = [];

function startProcess(def: ProcessDef): void {
  const extraEnv = def.name === 'job-service' ? getJobServiceEnv() : {};
  const env = { ...sharedEnv, ...extraEnv, PORT: String(def.port) };

  console.log(`Starting ${def.name} on port ${def.port}...`);

  const child = spawn('node', [def.script], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: ROOT,
  });

  child.stdout?.on('data', (data: Buffer) => {
    for (const line of data.toString().trimEnd().split('\n')) {
      console.log(`[${def.name}] ${line}`);
    }
  });

  child.stderr?.on('data', (data: Buffer) => {
    for (const line of data.toString().trimEnd().split('\n')) {
      console.error(`[${def.name}] ${line}`);
    }
  });

  child.on('exit', (code: number | null) => {
    console.log(`[${def.name}] exited with code ${code}`);
  });

  children.push(child);
}

function shutdown(): void {
  console.log('\nShutting down...');
  for (const child of children) {
    child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const processes = onlyName
  ? allProcesses.filter((p) => p.name === onlyName)
  : allProcesses;

if (processes.length === 0) {
  console.error(onlyName ? `Unknown process "${onlyName}".` : 'No processes to start.');
  console.log('Available:', allProcesses.map((p) => p.name).join(', '));
  process.exit(1);
}

console.log(`Starting: ${processes.map((p) => `${p.name} (:${p.port})`).join(', ')}`);

for (const def of processes) {
  startProcess(def);
}
