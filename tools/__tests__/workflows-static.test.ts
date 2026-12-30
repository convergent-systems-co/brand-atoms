/**
 * Static checks over every workflow in .github/workflows. Several of them run
 * only on a tag or by hand, so a broken step would otherwise show up when the
 * release is being cut.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse as parseYaml } from 'yaml';

type Step = {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  'working-directory'?: string;
  'continue-on-error'?: unknown;
};
type Job = { steps?: Step[]; 'continue-on-error'?: unknown };
type Workflow = { jobs?: Record<string, Job> };

const DIR = join('.github', 'workflows');

// Secrets the repository can read today. Add a name here only once it exists.
const SECRETS = new Set([
  'ADD_TO_PROJECT_PAT',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_ACCOUNT_TOKEN',
  'GITHUB_TOKEN',
]);

const workflows = readdirSync(DIR)
  .filter((f) => /\.ya?ml$/.test(f))
  .map((file) => {
    const raw = readFileSync(join(DIR, file), 'utf8');
    const jobs = Object.values((parseYaml(raw) as Workflow).jobs ?? {});
    return { file, raw, jobs, steps: jobs.flatMap((j) => j.steps ?? []) };
  });

// Matches "wrangler pages deploy" and pinned or floating "wrangler@x pages deploy".
// The command may be continued over several lines with backslashes.
const deploys = (step: Step): boolean =>
  /\bwrangler(@\S+)?\s+pages\s+deploy\b/.test((step.run ?? '').replace(/\\\r?\n/g, ' '));

const uses = (step: Step, action: string): boolean => step.uses?.startsWith(`${action}@`) ?? false;

const scripts = (dir: string): Record<string, string> =>
  JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts ?? {};

test('pnpm version comes only from packageManager in the root package.json', () => {
  assert.match(JSON.parse(readFileSync('package.json', 'utf8')).packageManager, /^pnpm@\d/);
  for (const { file, steps } of workflows) {
    for (const step of steps.filter((s) => uses(s, 'pnpm/action-setup'))) {
      assert.equal(step.with?.version, undefined, `${file}: remove "version"`);
      assert.equal(step.with?.package_json_file, undefined, `${file}: remove "package_json_file"`);
    }
  }
});

test('working directories and the scripts run in them exist', () => {
  for (const { file, steps } of workflows) {
    for (const step of steps) {
      const base = step['working-directory'] ?? '.';
      // A directory created by an earlier step cannot be checked here.
      assert.ok(existsSync(base), `${file}: working-directory ${base} does not exist`);
      for (const line of (step.run ?? '').split('\n')) {
        const cd = line.match(/^\s*cd (\S+) && /);
        const dir = cd?.[1] ? join(base, cd[1]) : base;
        const pnpm = line.match(/\bpnpm (?:run )?(build|check|lint|test|validate)\b/);
        if (pnpm?.[1])
          assert.ok(scripts(dir)[pnpm[1]], `${file}: no "${pnpm[1]}" script in ${dir}`);
        const python = line.match(/\bpython3? (\S+\.py)\b/);
        if (python?.[1]) assert.ok(existsSync(join(dir, python[1])), `${file}: no ${python[1]}`);
      }
    }
  }
});

test('only secrets that exist are referenced', () => {
  for (const { file, raw } of workflows) {
    for (const [, name] of raw.matchAll(/\$\{\{\s*secrets\.(\w+)/g)) {
      assert.ok(SECRETS.has(name as string), `${file}: unknown secret ${name}`);
    }
  }
});

test('Node versions can satisfy engines', () => {
  for (const { file, steps } of workflows) {
    for (const step of steps.filter((s) => uses(s, 'actions/setup-node'))) {
      // "22" resolves to the newest 22.x on the runner.
      assert.match(String(step.with?.['node-version']), /^(22|2[4-9])$/, `${file}: node-version`);
    }
  }
});

test('jobs that deploy the site check out LFS files', () => {
  for (const { file, jobs } of workflows) {
    for (const { steps = [] } of jobs) {
      if (!steps.some(deploys)) continue;
      const checkout = steps.find((s) => uses(s, 'actions/checkout'));
      assert.equal(checkout?.with?.lfs, true, `${file}: checkout needs lfs: true`);
    }
  }
});

test('jobs that deploy the site validate and test first', () => {
  const checks = [
    /^pnpm validate$/m,
    /^pnpm test$/m,
    /^cd web && pnpm test$/m,
    /^cd web && pnpm check$/m,
  ];
  for (const { file, jobs } of workflows) {
    for (const { steps = [] } of jobs) {
      const deploy = steps.findIndex(deploys);
      if (deploy === -1) continue;
      const before = steps
        .slice(0, deploy)
        .map((s) => (s.run ?? '').trim())
        .join('\n');
      for (const check of checks) assert.match(before, check, `${file}: before deploy`);
    }
  }
});

test('no check before a deploy may fail without stopping it', () => {
  for (const { file, jobs } of workflows) {
    for (const job of jobs) {
      const steps = job.steps ?? [];
      const deploy = steps.findIndex(deploys);
      if (deploy === -1) continue;
      for (const step of [job, ...steps.slice(0, deploy)]) {
        const value = step['continue-on-error'];
        assert.ok(value === undefined || value === false, `${file}: remove continue-on-error`);
      }
    }
  }
});

test('the catalog build has its Python imports installed', () => {
  for (const { file, steps } of workflows) {
    if (!steps.some((s) => (s.run ?? '').includes('build-exports.py'))) continue;
    const installs = steps.map((s) => s.run ?? '').filter((r) => r.includes('pip install'));
    for (const name of ['jsonschema', 'pyyaml']) {
      assert.ok(
        installs.some((r) => r.includes(name)),
        `${file}: pip install ${name}`,
      );
    }
  }
});
