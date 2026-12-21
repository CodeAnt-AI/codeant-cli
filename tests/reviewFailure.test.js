import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../src/index.js', import.meta.url));
const message = 'The review model timed out. Try again with fewer changes.';
let dir, repo, server, failedStage, terminalReply;
const stages = [];

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'review-failure-'));
  repo = path.join(dir, 'repo');
  await mkdir(repo);
  const git = (...args) => exec('git', args, { cwd: repo });
  await git('init', '-q');
  await git('config', 'user.name', 'Test');
  await git('config', 'user.email', 'test@example.org');
  await git('commit', '--allow-empty', '-qm', 'base');
  await writeFile(path.join(repo, 'sample.js'), 'export const sample = 1;\n');
  await git('add', 'sample.js');
  await git('commit', '-qm', 'change');
  await mkdir(path.join(dir, '.codeant'));
  await writeFile(path.join(dir, '.codeant/config.json'), '{"apiKeyV2":"local-test"}');

  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const stage = JSON.parse(body).prompt_template_name || 'feedback_generator';
    stages.push(stage);
    const failed = stage === failedStage && !terminalReply;
    res.writeHead(failed ? 500 : 200, { 'Content-Type': 'application/json' });
    const output = stage === 'risk_planner' ? { risk_hypotheses: '' } : { code_suggestions: [{}] };
    const reply = stage === failedStage && terminalReply ? terminalReply : { output };
    res.end(JSON.stringify(failed ? { error: message } : {
      session_id: 'local', done: true, response: {}, ...reply,
    }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
});

it.each([
  ['interactive', 'feedback_generator', null, message],
  ['headless', 'feedback_generator', null, message],
  ['headless', 'rejector', null, message],
  ['headless', 'feedback_generator', {}, 'missing or invalid'],
  ['headless', 'rejector', { parsing_error: true, output: { code_suggestions: [] } }, 'failed to parse'],
])('%s reports %s failure (%j)', async (mode, stage, reply, expected) => {
  failedStage = stage;
  terminalReply = reply;
  stages.length = 0;
  const trace = path.join(dir, `git-${mode}-${stage}.log`);
  const args = [cli, 'review', '--last-commit'];
  if (mode === 'headless') args.push('--headless');
  const failure = await exec(process.execPath, args, {
    cwd: repo,
    timeout: 10000,
    env: { ...process.env, HOME: dir, GIT_TRACE: trace, CODEANT_TELEMETRY_DISABLED: '1',
      CODEANT_API_URL: `http://127.0.0.1:${server.address().port}`, CODEANT_API_TOKEN: 'local-test' },
  }).catch(err => err);
  expect(failure.code).toBe(1);
  expect(failure.stdout + failure.stderr).toContain(expected);
  if (mode === 'headless') expect(JSON.parse(failure.stdout).error).toContain(expected);
  expect(stages).toEqual(stage === 'rejector'
    ? ['risk_planner', 'feedback_generator', 'rejector']
    : ['risk_planner', 'feedback_generator']);
  expect(await readFile(trace, 'utf8')).not.toContain('git fetch');
}, 15000);

it.each(['interactive', 'headless'])('reviews uncommitted worktree changes without fetching in %s mode', async mode => {
  const worktree = path.join(dir, `worktree-${mode}`);
  await exec('git', ['worktree', 'add', '--detach', worktree, 'HEAD'], { cwd: repo });
  await writeFile(path.join(worktree, 'sample.js'), 'export const sample = 2;\n');
  await writeFile(path.join(worktree, 'new.js'), 'export const added = true;\n');

  failedStage = 'feedback_generator';
  terminalReply = { output: { code_suggestions: [] } };
  stages.length = 0;
  const trace = path.join(dir, `git-uncommitted-${mode}.log`);
  const args = [cli, 'review', '--uncommitted'];
  if (mode === 'headless') args.push('--headless');
  const { stdout } = await exec(process.execPath, args, {
    cwd: worktree,
    timeout: 10000,
    env: { ...process.env, HOME: dir, GIT_TRACE: trace, CODEANT_TELEMETRY_DISABLED: '1',
      CODEANT_API_URL: `http://127.0.0.1:${server.address().port}`, CODEANT_API_TOKEN: 'local-test' },
  });
  expect(stages).toEqual(['risk_planner', 'feedback_generator']);
  if (mode === 'headless') {
    expect(JSON.parse(stdout).meta.reviewed_files.sort()).toEqual(['new.js', 'sample.js']);
  }
  expect(await readFile(trace, 'utf8')).not.toContain('git fetch');
}, 15000);
