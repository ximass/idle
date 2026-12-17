import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const readJson = (path) => JSON.parse(read(path));

const memoryPath = 'harness/memories/project.md';
const visualPath = 'harness/rules/visual.md';
const claude = readJson('.claude/settings.json');
const codex = readJson('.codex/hooks.json');
const opencode = readJson('opencode.json');
const { invocations, requireApproval } = readJson('harness/rules/git.json');
const prefixes = invocations.flatMap((invocation) => (
  requireApproval.map((command) => [...invocation, ...command])
));

test('Claude Code e OpenCode referenciam a regra visual e a memória compartilhadas', () => {
  const patterns = prefixes.map((prefix) => `${prefix.join(' ')} *`);
  assert.equal(read('CLAUDE.md').trim(), '@AGENTS.md');
  assert.ok(read('AGENTS.md').includes(memoryPath));
  assert.ok(read('AGENTS.md').includes(visualPath));
  assert.ok(read(memoryPath).trim());
  assert.match(read(visualPath), /64 × 64 px/);
  assert.ok(read(visualPath).includes('../../docs/arte/personagens-v2.md'));
  assert.ok(read(visualPath).includes('../../docs/arte/equipamentos-v2.md'));
  assert.match(read('docs/arte/equipamentos-v2.md'), /pivô/);
  assert.match(read('docs/arte/personagens-v2.md'), /Prompt mestre/);
  assert.deepEqual(opencode.instructions, [visualPath, memoryPath]);
  assert.deepEqual(claude.permissions.ask, patterns.map((pattern) => `Bash(${pattern})`));
  assert.deepEqual(opencode.permission.bash, Object.fromEntries(
    patterns.map((pattern) => [pattern, 'ask']),
  ));
});

test('os hooks entregam regra visual e memória da raiz e de um subdiretório', {
  skip: process.platform === 'win32' && 'A execução dos comandos de hook neste teste usa /bin/sh.',
}, () => {
  const expected = {
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: [read(visualPath).trim(), read(memoryPath).trim()].join('\n\n'),
    },
  };
  const matcher = new RegExp(codex.hooks.SessionStart[0].matcher);
  for (const source of ['startup', 'resume', 'compact']) {
    assert.ok(matcher.test(source), source);
  }
  for (const settings of [codex, claude]) {
    const { command } = settings.hooks.SessionStart[0].hooks[0];
    for (const cwd of [root, join(root, 'docs')]) {
      const result = execFileSync('/bin/sh', ['-c', command], {
        cwd,
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        input: '{}',
        encoding: 'utf8',
      });
      assert.deepEqual(JSON.parse(result), expected);
    }
  }
});

test('Codex pede aprovação para os mesmos prefixos e preserva consultas', (context) => {
  const cli = spawnSync('codex', ['--version'], { encoding: 'utf8' });
  if (cli.error?.code === 'ENOENT') {
    context.skip('Codex CLI indisponível.');
    return;
  }
  assert.equal(cli.status, 0, cli.stderr);

  const policy = ['execpolicy', 'check', '--rules', '.codex/rules/git.rules', '--'];
  const decision = (args) => JSON.parse(execFileSync('codex', [...policy, ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })).decision;

  for (const prefix of prefixes) {
    assert.equal(decision(prefix), 'prompt', prefix.join(' '));
    assert.equal(decision([...prefix, 'exemplo']), 'prompt', prefix.join(' '));
  }
  for (const invocation of invocations) {
    assert.equal(decision([...invocation, 'diff', '--check']), undefined);
    assert.equal(decision([...invocation, 'reset', '--soft', 'HEAD']), undefined);
  }
});
