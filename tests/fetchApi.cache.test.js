import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const exec = promisify(execFile);
const [major, minor] = process.versions.node.split('.').map(Number);
const supportsCache = (major > 22 || (major === 22 && minor >= 19)) &&
  await import('@keyv/sqlite').then(() => true, () => false);

describe.skipIf(!supportsCache)('persistent fetchApi cache', () => {
  let directory;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'codeant-fetch-cache-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  async function run(script, now = 1_000_000, nodeArgs = []) {
    const { stdout } = await exec(process.execPath, [...nodeArgs, '--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { access, stat } from 'node:fs/promises';
      import { createHash } from 'node:crypto';
      import os from 'node:os';
      import { join } from 'node:path';
      import { syncBuiltinESMExports } from 'node:module';
      const { DatabaseSync } = await import('node:sqlite').catch(() => ({}));

      const directory = process.env.CODEANT_TEST_CACHE_HOME;
      os.homedir = () => directory;
      syncBuiltinESMExports();
      Date.now = () => ${now};
      const file = join(directory, '.codeant', 'cache', 'fetch-api.sqlite');
      const { clearFetchApiCache, fetchApi, fetchApiResponse, fetchAppApi } =
        await import('./src/utils/fetchApi.js');
      const repoList = '/extension/scans2/listrepos';
      const branches = '/extension/branches/all';
      const defaultBranch = '/extension/branches/default';
      const updateBranch = '/extension/branches/update-default';
      const repo = 'acme/repo';
      let calls = 0;
      globalThis.fetch = (url) => Response.json(new URL(url).pathname === repoList
        ? { repos: [++calls] } : { branches: [++calls] });
      ${script}
    `], {
      timeout: 8_000,
      env: {
        ...process.env,
        CODEANT_TEST_CACHE_HOME: directory,
        CODEANT_API_TOKEN: 'cache-test-token',
        CODEANT_API_URL: 'https://cache.test',
        CODEANT_NO_CACHE: '',
      },
    });
    return stdout.trim();
  }

  it.skipIf(!process.allowedNodeEnvironmentFlags.has('--no-experimental-sqlite'))(
    'uses live requests without creating a cache file when SQLite is disabled',
    async () => {
      await run(`
        assert.deepEqual(await fetchApi(repoList, 'POST', { org: 'acme' }), { repos: [1] });
        assert.deepEqual(await fetchApi(repoList, 'POST', { org: 'acme' }), { repos: [2] });
        await assert.rejects(access(file), { code: 'ENOENT' });
      `, undefined, ['--no-experimental-sqlite']);
    },
  );

  it('reuses responses across processes and clears expired rows on first use', async () => {
    await run(`
      assert.deepEqual(await fetchApi(repoList, 'POST', { org: 'acme' }), { repos: [1] });
      assert.deepEqual(await fetchApi(branches, 'POST', { repo }), { branches: [2] });
    `);
    await run(`
      assert.deepEqual(await fetchApi(repoList, 'POST', { org: 'acme' }), { repos: [1] });
      assert.equal(calls, 0);
      const db = new DatabaseSync(file);
      assert.equal(db.prepare('SELECT count(*) AS count FROM fetch_api_cache').get().count, 1);
      db.close();
      assert.deepEqual(await fetchApi(branches, 'POST', { repo }), { branches: [1] });
      assert.equal(calls, 1);
    `, 1_031_000);
  });

  it('scopes entries to the request, tenant, credential, and API host', async () => {
    await run(`
      const tenant = { organization: 'acme', service: 'github', providerBaseUrl: '' };
      const read = (org, scope = tenant) => fetchAppApi(repoList, 'POST', { org }, scope);
      assert.deepEqual(await read('acme'), { repos: [1] });
      assert.deepEqual(await read('acme'), { repos: [1] });
      await read('other');
      await read('acme', { ...tenant, organization: 'other' });
      await fetchAppApi(repoList + '?offset=5', 'POST', { org: 'acme' }, tenant);
      process.env.CODEANT_API_URL = 'https://other.test';
      await read('acme');
      process.env.CODEANT_API_URL = 'https://cache.test';
      process.env.CODEANT_API_TOKEN = 'second-token';
      await read('acme');
      assert.equal(calls, 6);
      await clearFetchApiCache('cache-test-token');
      assert.deepEqual(await read('acme'), { repos: [6] });
      process.env.CODEANT_API_TOKEN = 'cache-test-token';
      assert.deepEqual(await read('acme'), { repos: [7] });
    `);
  });

  it('evicts branch entries after a successful update and rejects an older in-flight write', async () => {
    await run(`
      await fetchApi(defaultBranch, 'POST', { repo });
      await fetchApi(defaultBranch, 'POST', { repo: 'acme/other' });
      let finishOlder;
      let startOlder;
      const started = new Promise((resolve) => { startOlder = resolve; });
      const nextFetch = globalThis.fetch;
      globalThis.fetch = (url) => {
        if (new URL(url).pathname !== branches || finishOlder) return nextFetch(url);
        startOlder();
        return new Promise((resolve) => { finishOlder = resolve; });
      };
      const older = fetchApi(branches, 'POST', { repo });
      await started;
      await fetchApi(updateBranch, 'POST', { repo, branch: 'next' });
      finishOlder(Response.json({ branches: ['old'] }));
      assert.deepEqual(await older, { branches: ['old'] });
      assert.deepEqual(await fetchApi(branches, 'POST', { repo }), { branches: [4] });
      assert.deepEqual(await fetchApi(defaultBranch, 'POST', { repo }), { branches: [5] });
      assert.deepEqual(await fetchApi(defaultBranch, 'POST', { repo: 'acme/other' }), { branches: [2] });
    `);
  });

  it('bypasses raw requests, opt-outs, invalid replies, and live scan results', async () => {
    await run(`
      const body = { org: 'acme' };
      const read = () => fetchApi(repoList, 'POST', body);
      await read();
      await fetchApiResponse(repoList, { method: 'POST', body });
      await fetchApi(repoList, 'POST', body, { skipCache: true });
      process.env.CODEANT_NO_CACHE = '1';
      await read();
      delete process.env.CODEANT_NO_CACHE;
      assert.equal(calls, 4);
      assert.deepEqual(await read(), { repos: [1] });
      globalThis.fetch = () => Response.json({ status: 'error', repos: [++calls] });
      const readError = () => fetchApi(repoList, 'POST', { org: 'error' });
      await readError();
      await readError();
      assert.equal(calls, 6);

      const states = ['running', 'done', 'running', undefined, 'done'];
      globalThis.fetch = () => Response.json({ status: states.shift(), results: [++calls] });
      const scan = { repo, commit_id: 'same-commit', result_type: 'anti_patterns' };
      for (const status of [...states]) {
        assert.equal((await fetchApi('/extension/scans2/fetch-results', 'POST', scan)).status, status);
      }
      assert.equal(calls, 11);
    `);
  });

  it('bypasses a locked database and skips oversized entries', async () => {
    await run(`
      await fetchApi(repoList, 'POST', { org: 'acme' });
      const db = new DatabaseSync(file);
      db.exec('BEGIN EXCLUSIVE');
      try {
        assert.deepEqual(await fetchApi(repoList, 'POST', { org: 'acme' }), { repos: [2] });
      } finally {
        db.exec('ROLLBACK');
        db.close();
      }
      globalThis.fetch = () => Response.json({ repos: [{ id: ++calls, value: 'x'.repeat(1024 * 1024) }] });
      await fetchApi(repoList, 'POST', { org: 'large' });
      await fetchApi(repoList, 'POST', { org: 'large' });
      assert.equal(calls, 4);
    `);
  });

  it('evicts earliest-expiring rows when the database reaches its size limit', async () => {
    await run(`
      globalThis.fetch = () => Response.json({ repos: [{ id: ++calls, value: 'x'.repeat(950_000) }] });
      let now = Date.now();
      Date.now = () => now++;
      for (let i = 0; i < 68; i++) await fetchApi(repoList, 'POST', { org: String(i) });
    `);
    await run(`
      globalThis.fetch = () => Response.json({ repos: [{ id: ++calls, value: 'x'.repeat(950_000) }] });
      assert.equal((await fetchApi(repoList, 'POST', { org: '0' })).repos[0].id, 1);
      assert.equal(calls, 0);
      for (let i = 68; i < 75; i++) await fetchApi(repoList, 'POST', { org: String(i) });
      assert.ok((await stat(file)).size <= 64 * 1024 * 1024);
      const db = new DatabaseSync(file);
      const firstKey = createHash('sha256').update(JSON.stringify([
        1, 'https://cache.test' + repoList, 'POST', JSON.stringify({ org: '0' }), null,
      ])).digest('hex');
      assert.equal(db.prepare('SELECT 1 FROM fetch_api_cache WHERE key LIKE ?').get('%:' + firstKey), undefined);
      db.close();
      assert.equal((await fetchApi(repoList, 'POST', { org: '74' })).repos[0].id, 7);
      assert.equal(calls, 7);
    `, 1_010_000);
  }, 10_000);
});
