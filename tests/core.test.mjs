// Run with: node --test tests/core.test.mjs
// These tests use a mocked Cordis context and temporary files only. They never
// touch any real character data or memory folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { apply, buildImportPreview, ensureMemoryScaffold, ensureChineseThinkingRule } from '../index.js';

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function mockContext(options = {}) {
  const tools = new Map();
  const routes = [];
  const cleanups = [];
  const registered = new Map(); // id -> { definition, broken }
  const calls = [];
  let unregistered = 0;

  const agentPresets = {
    async register(definition) {
      calls.push('register:' + definition.id);
      if (options.registerDelay) await new Promise((resolve) => setTimeout(resolve, options.registerDelay));
      if (registered.has(definition.id)) throw new Error('Duplicate agent preset: ' + definition.id);
      const record = { definition, broken: undefined };
      registered.set(definition.id, record);
      return async () => {
        calls.push('unregister:' + definition.id);
        unregistered += 1;
        if (registered.get(definition.id) === record) registered.delete(definition.id);
      };
    },
    async list() {
      return [...registered.entries()].map(([id, record]) => ({ id, ...(record.broken ? { broken: record.broken } : {}) }));
    },
  };
  const toolsService = {
    register(definition) {
      tools.set(definition.name, definition);
      return () => tools.delete(definition.name);
    },
  };
  const webServer = {
    register(route) {
      routes.push(route);
      return () => {};
    },
  };
  const ctx = {
    agentPresets,
    tools: toolsService,
    webServer,
    logger: { warn() {}, info() {} },
    effect(fn) {
      const disposer = fn();
      if (typeof disposer === 'function') cleanups.push(disposer);
      return () => {};
    },
  };
  return {
    ctx, tools, routes, cleanups, registered, calls,
    get unregistered() { return unregistered; },
    handler() { return routes[0].handler; },
    async dispose() { for (const cleanup of cleanups.splice(0)) await cleanup(); },
  };
}

function request(handler, method, url, body, chunkSize) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    let status = 0;
    let text = '';
    const res = {
      writeHead(code) { status = code; },
      end(chunk) { text += String(chunk ?? ''); resolve({ status, text }); },
    };
    Promise.resolve().then(() => handler(req, res)).catch(reject);
    if (method !== 'GET' && body !== undefined) {
      const buf = Buffer.from(body, 'utf8');
      let offset = 0;
      const push = () => {
        if (offset >= buf.length) { req.emit('end'); return; }
        const size = chunkSize ? Math.min(chunkSize, buf.length - offset) : buf.length - offset;
        req.emit('data', buf.subarray(offset, offset + size));
        offset += size;
        setImmediate(push);
      };
      setImmediate(push);
    } else if (method !== 'GET') {
      setImmediate(() => req.emit('end'));
    }
  });
}

function char(id, name, persona, memoryDir, order = 1) {
  return { id, name, description: '', persona, memoryDir, order, enabled: true };
}

function freshEnv(prefix, characters, options = {}) {
  const root = tempDir(prefix);
  const dataFile = path.join(root, 'characters.json');
  fs.writeFileSync(dataFile, JSON.stringify({ version: 1, characters }, null, 2));
  const env = mockContext(options);
  env.root = root;
  env.dataFile = dataFile;
  return env;
}

test('buildImportPreview reads master-profile and appends memory + thinking rules', () => {
  const dir = tempDir('hub-import-');
  try {
    fs.writeFileSync(path.join(dir, 'master-profile.md'), '# 测试角色\n\n我是测试角色。');
    fs.writeFileSync(path.join(dir, '记忆卡.md'), '## 一｜我是谁\n');
    const preview = buildImportPreview(dir);
    assert.equal(preview.sourceFile, 'master-profile.md');
    assert.equal(preview.name, path.basename(dir));
    assert.match(preview.persona, /你的记忆目录是/);
    assert.match(preview.persona, /不写「草稿：」/);
    assert.match(preview.persona, /思考也用中文组织/);
    assert.match(preview.persona, /我是测试角色/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('buildImportPreview finds a *档案*.md file', () => {
  const dir = tempDir('hub-import2-');
  try {
    fs.writeFileSync(path.join(dir, '角色-档案.md'), '我是测试角色。');
    fs.writeFileSync(path.join(dir, '记忆卡.md'), '我的记忆卡');
    assert.equal(buildImportPreview(dir).sourceFile, '角色-档案.md');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('ensureMemoryScaffold creates eight chapters and never overwrites an existing card', () => {
  const dir = tempDir('hub-scaffold-');
  try {
    ensureMemoryScaffold(dir, '测试');
    const card = fs.readFileSync(path.join(dir, '记忆卡.md'), 'utf8');
    assert.equal((card.match(/^## /gm) || []).length, 8);
    assert.match(card, /^## 二｜我是怎么说话的$/m);
    assert.match(card, /^### 2\.1 我说话的方式$/m);
    assert.match(card, /^### 2\.2 说话准则$/m);
    assert.ok(fs.statSync(path.join(dir, '日记')).isDirectory());
    fs.writeFileSync(path.join(dir, '记忆卡.md'), 'keep me');
    ensureMemoryScaffold(dir, '另一个名字');
    assert.equal(fs.readFileSync(path.join(dir, '记忆卡.md'), 'utf8'), 'keep me');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('concurrent saves are serialized and the registered preset matches the final disk state', async () => {
  const env = freshEnv('hub-race-', [char('one', '一号', '人设一', path.join(os.tmpdir(), 'hub-race-mem'), 1)]);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const h = env.handler();
    const save = (name, persona) => request(h, 'POST', '/dsh-character-hub/api/save',
      JSON.stringify({ character: { id: 'one', name, persona, memoryDir: path.join(env.root, 'mem-one') } }));
    await Promise.all([save('改名二', 'v2'), save('改名三', 'v3')]);
    const disk = JSON.parse(fs.readFileSync(env.dataFile, 'utf8')).characters[0];
    const record = env.registered.get('one');
    assert.ok(record);
    assert.equal(disk.name, '改名三');
    assert.equal(record.definition.name, disk.name);
    assert.ok(record.definition.plugins[0].config.prefix.startsWith('v3'));
    assert.match(record.definition.plugins[0].config.prefix, /思考也用中文组织/);
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('createOnly refuses an existing id instead of overwriting it', async () => {
  const env = freshEnv('hub-createonly-', [char('one', '一号', '原人设', path.join(os.tmpdir(), 'hub-co-mem'))]);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const r = await request(env.handler(), 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      createOnly: true,
      character: { id: 'one', name: '覆盖', persona: '新', memoryDir: path.join(env.root, 'mem-one') },
    }));
    assert.equal(r.status, 400);
    assert.match(r.text, /已经存在/);
    const disk = JSON.parse(fs.readFileSync(env.dataFile, 'utf8')).characters[0];
    assert.equal(disk.name, '一号');
    assert.equal(disk.persona, '原人设');
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('UTF-8 bodies split into one-byte chunks arrive intact; empty memoryDir gets the default path and placeholder replaced', async () => {
  const env = freshEnv('hub-chunks-', []);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const body = JSON.stringify({ createOnly: true, character: { id: 'two', name: '二号', persona: '甲乙丙丁（填你的记忆目录）', memoryDir: '' } });
    const r = await request(env.handler(), 'POST', '/dsh-character-hub/api/save', body, 1);
    assert.equal(r.status, 200, r.text);
    const saved = JSON.parse(fs.readFileSync(env.dataFile, 'utf8')).characters[0];
    assert.equal(saved.name, '二号');
    const expectedDir = path.join(env.root, 'memory', 'two');
    assert.equal(saved.memoryDir, expectedDir);
    assert.ok(saved.persona.startsWith('甲乙丙丁' + expectedDir));
    assert.match(saved.persona, /思考也用中文组织/);
    assert.equal((saved.persona.match(/思考也用中文组织/g) || []).length, 1);
    assert.ok(fs.existsSync(path.join(expectedDir, '记忆卡.md')));
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('corrupt characters.json is reported and never overwritten', async () => {
  const env = freshEnv('hub-bad-', []);
  try {
    const original = '{ broken';
    fs.writeFileSync(env.dataFile, original);
    await apply(env.ctx, { dataFile: env.dataFile });
    const state = await request(env.handler(), 'GET', '/dsh-character-hub/api/state');
    assert.equal(state.status, 500);
    assert.match(state.text, /读取失败/);
    const save = await request(env.handler(), 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      character: { id: 'x', name: 'X', persona: 'p', memoryDir: path.join(env.root, 'm') },
    }));
    assert.equal(save.status, 400);
    assert.equal(fs.readFileSync(env.dataFile, 'utf8'), original);
    const list = await env.tools.get('character_hub_list').execute({});
    assert.equal(list.ok, false);
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('Chinese thinking rule is inserted once and respects existing wording', () => {
  const scaffolded = '人设正文\n\n## 思考规则（角色簿自动补上）\n- 不写「草稿：」\n';
  const withRule = ensureChineseThinkingRule(scaffolded);
  assert.match(withRule, /思考也用中文组织/);
  assert.equal((withRule.match(/思考也用中文组织/g) || []).length, 1);
  assert.equal(ensureChineseThinkingRule(withRule), withRule);
  for (const wording of ['- 想事情用中文。', '**思考也用中文**', '思考默认用中文写。']) {
    assert.equal(ensureChineseThinkingRule(wording), wording);
  }
  const plain = ensureChineseThinkingRule('只有人设。');
  assert.match(plain, /只有人设。\n\n- 思考也用中文组织/);
});

test('disposing while register() is in flight unregisters the late registration', async () => {
  const env = freshEnv('hub-late-', [char('one', '一号', '人设一', path.join(os.tmpdir(), 'hub-late-mem'))], { registerDelay: 40 });
  try {
    const applying = apply(env.ctx, { dataFile: env.dataFile });
    // apply() registers tools/effect synchronously before waiting on the preset mount.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await env.dispose();
    await applying;
    assert.equal(env.registered.size, 0);
    assert.ok(env.unregistered >= 1);
  } finally { fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('preset activation failures from agentPresets.list() surface as presetError', async () => {
  const env = freshEnv('hub-health-', [char('one', '一号', '人设一', path.join(os.tmpdir(), 'hub-health-mem'))]);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const record = env.registered.get('one');
    record.broken = 'mount failed';
    // The plugin schedules a health check after apply() finishes.
    await new Promise((resolve) => setTimeout(resolve, 160));
    const list = await env.tools.get('character_hub_list').execute({});
    assert.equal(list.ok, true);
    assert.match(list.text, /预设激活失败：mount failed/);
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});
