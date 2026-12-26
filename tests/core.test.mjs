// Run with: node --test tests/core.test.mjs
// These tests use a mocked Cordis context and temporary files only. They never
// touch any real character data or memory folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { apply, buildImportPreview, ensureMemoryScaffold, ensureChineseThinkingRule, applyMemoryModeToPersona } from '../index.js';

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

test('buildImportPreview reads master-profile and appends memory + thinking rules by default', () => {
  const dir = tempDir('hub-import-');
  try {
    fs.writeFileSync(path.join(dir, 'master-profile.md'), '# 测试角色\n\n我是测试角色。');
    fs.writeFileSync(path.join(dir, '记忆卡.md'), '## 一｜我是谁\n');
    const preview = buildImportPreview(dir);
    assert.equal(preview.sourceFile, 'master-profile.md');
    assert.equal(preview.name, path.basename(dir));
    assert.equal(preview.memoryMode, 'self');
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

test('buildImportPreview in xingxi mode omits self-memory instructions and only adds thinking rules', () => {
  const dir = tempDir('hub-import-xingxi-');
  try {
    fs.writeFileSync(path.join(dir, 'master-profile.md'), '# 测试角色\n\n我是测试角色。\n');
    const preview = buildImportPreview(dir, 'xingxi');
    assert.equal(preview.memoryMode, 'xingxi');
    assert.doesNotMatch(preview.persona, /你的记忆目录是|你的记性|先看看记忆|记忆卡\.md|当天的事写进/);
    assert.match(preview.persona, /不写「草稿：」/);
    assert.match(preview.persona, /思考也用中文组织/);
    assert.match(preview.persona, /我是测试角色/);
    assert.throws(() => buildImportPreview(dir, 'invalid-mode'), /记忆方式只能是/);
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
    assert.match(record.definition.plugins[0].config.prefix, /你的记忆目录是/);
    assert.ok(!record.definition.plugins.some((plugin) => plugin.name === '@deepseek-ai/dsh-tool-pwsh'));
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('missing memoryMode defaults to self and only enablePwsh adds the Windows PowerShell tool', async () => {
  const env = freshEnv('hub-default-self-', [char('one', '一号', '旧角色人设', path.join(os.tmpdir(), 'hub-default-self-mem'))]);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const state = await request(env.handler(), 'GET', '/dsh-character-hub/api/state');
    const stateJson = JSON.parse(state.text);
    assert.equal(stateJson.defaultMemoryMode, 'self');
    assert.equal(stateJson.characters[0].memoryMode, 'self');
    assert.match(stateJson.characters[0].persona, /你的记忆目录是/);
    const record = env.registered.get('one');
    assert.ok(!record.definition.plugins.some((plugin) => plugin.name === '@deepseek-ai/dsh-tool-pwsh'));

    const env2 = freshEnv('hub-enable-pwsh-', [char('two', '二号', '人设二', path.join(os.tmpdir(), 'hub-enable-pwsh-mem'))]);
    try {
      await apply(env2.ctx, { dataFile: env2.dataFile, enablePwsh: true, defaultMemoryMode: 'xingxi' });
      const rec2 = env2.registered.get('two');
      const hasPwsh = rec2.definition.plugins.some((plugin) => plugin.name === '@deepseek-ai/dsh-tool-pwsh');
      assert.equal(hasPwsh, process.platform === 'win32');
      assert.doesNotMatch(rec2.definition.plugins[0].config.prefix, /你的记忆目录是|当天的事写进/);
      const state2 = JSON.parse((await request(env2.handler(), 'GET', '/dsh-character-hub/api/state')).text);
      assert.equal(state2.defaultMemoryMode, 'xingxi');
      assert.equal(state2.characters[0].memoryMode, 'xingxi');
    } finally { await env2.dispose(); fs.rmSync(env2.root, { recursive: true, force: true }); }
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('xingxi characters store a path, strip known auto-memory blocks, and never create memory files', async () => {
  const env = freshEnv('hub-xingxi-', []);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const h = env.handler();
    const oldMemoryDir = path.join(env.root, 'old-mem');
    const oldPersona = applyMemoryModeToPersona('人设正文。', 'self', oldMemoryDir);
    const newMemoryDir = path.join(env.root, 'external-mem');
    fs.mkdirSync(path.join(newMemoryDir, '日记'), { recursive: true });
    fs.writeFileSync(path.join(newMemoryDir, '记忆卡.md'), '星汐写的卡');
    fs.writeFileSync(path.join(newMemoryDir, '日记', 'note.md'), '星汐写的日记');
    const r = await request(h, 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      createOnly: true,
      character: { id: 'star', name: '星角', persona: oldPersona, memoryDir: newMemoryDir, memoryMode: 'xingxi' },
    }));
    assert.equal(r.status, 200, r.text);
    const saved = JSON.parse(fs.readFileSync(env.dataFile, 'utf8')).characters[0];
    assert.equal(saved.memoryMode, 'xingxi');
    assert.equal(saved.memoryDir, newMemoryDir);
    assert.equal(saved.persona.includes('人设正文。'), true);
    assert.doesNotMatch(saved.persona, /你的记忆目录是|你的记性|先看看记忆|当天的事写进|记忆卡\.md/);
    assert.match(saved.persona, /不写「草稿：」/);
    assert.equal(fs.readFileSync(path.join(newMemoryDir, '记忆卡.md'), 'utf8'), '星汐写的卡');
    assert.equal(fs.readFileSync(path.join(newMemoryDir, '日记', 'note.md'), 'utf8'), '星汐写的日记');
    const missingDir = path.join(env.root, 'not-created');
    const r2 = await request(h, 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      createOnly: true,
      character: { id: 'star2', name: '星角二', persona: '另一份人设', memoryDir: missingDir, memoryMode: 'xingxi' },
    }));
    assert.equal(r2.status, 200, r2.text);
    assert.equal(fs.existsSync(missingDir), false);
    const rec = env.registered.get('star2');
    assert.doesNotMatch(rec.definition.plugins[0].config.prefix, /你的记忆目录是|当天的事写进/);
    assert.match(rec.definition.plugins[0].config.prefix, /另一份人设/);
    const bad = await request(h, 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      character: { id: 'bad', name: '坏', persona: 'p', memoryDir: path.join(env.root, 'm'), memoryMode: 'unknown' },
    }));
    assert.equal(bad.status, 400);
    assert.match(bad.text, /记忆方式只能是/);
  } finally { await env.dispose(); fs.rmSync(env.root, { recursive: true, force: true }); }
});

test('changing only memoryMode re-registers the preset and switching back to self prepares missing files without overwriting', async () => {
  const env = freshEnv('hub-switch-', []);
  try {
    await apply(env.ctx, { dataFile: env.dataFile });
    const h = env.handler();
    const memDir = path.join(env.root, 'switch-mem');
    const first = await request(h, 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      createOnly: true,
      character: { id: 'mode', name: '模式', persona: '稳定人设', memoryDir: memDir, memoryMode: 'self' },
    }));
    assert.equal(first.status, 200, first.text);
    const before = env.registered.get('mode').definition;
    const toX = await request(h, 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      character: { id: 'mode', memoryMode: 'xingxi' },
    }));
    assert.equal(toX.status, 200, toX.text);
    const jsonX = JSON.parse(toX.text);
    assert.equal(jsonX.modeChanged, true);
    assert.equal(jsonX.previousMode, 'self');
    const afterX = env.registered.get('mode').definition;
    assert.notEqual(afterX, before);
    assert.doesNotMatch(afterX.plugins[0].config.prefix, /你的记忆目录是|当天的事写进/);
    assert.match(afterX.plugins[0].config.prefix, /稳定人设/);
    assert.ok(fs.existsSync(path.join(memDir, '记忆卡.md')));
    assert.match(fs.readFileSync(path.join(memDir, '记忆卡.md'), 'utf8'), /我是谁/);

    fs.writeFileSync(path.join(memDir, '记忆卡.md'), '我改过的卡');
    fs.writeFileSync(path.join(memDir, '日记', '2026-01-01.md'), '我的日记');
    const back = await request(h, 'POST', '/dsh-character-hub/api/save', JSON.stringify({
      character: { id: 'mode', memoryMode: 'self' },
    }));
    assert.equal(back.status, 200, back.text);
    const jsonSelf = JSON.parse(back.text);
    assert.equal(jsonSelf.modeChanged, true);
    assert.equal(jsonSelf.previousMode, 'xingxi');
    assert.equal(fs.readFileSync(path.join(memDir, '记忆卡.md'), 'utf8'), '我改过的卡');
    assert.equal(fs.readFileSync(path.join(memDir, '日记', '2026-01-01.md'), 'utf8'), '我的日记');
    const afterSelf = env.registered.get('mode').definition;
    assert.match(afterSelf.plugins[0].config.prefix, /你的记忆目录是/);
    assert.equal((afterSelf.plugins[0].config.prefix.match(/思考也用中文组织/g) || []).length, 1);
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

test('xingxi cleanup removes the old UI starter memory template and switching back refreshes the path', () => {
  const starter = [
    '你是测试角色。',
    '',
    '## 你怎么想',
    '- 不替对方决定动作、台词、感受。',
    '',
    '## 你的记性',
    '你的记忆目录：（填你的记忆目录）',
    '- 新会话先读 记忆卡.md，再看 日记/ 里最新的 .md；没有就当第一次见。',
    '- 聊到要紧事、对方说了重要的事，或对方说「记一下」时，用 read/write 写进记忆卡.md 或 日记/YYYY-MM-DD.md，不必每轮都写。',
    '- 记忆卡.md 按固定八章写：我是谁 / 我是怎么说话的 / 对方是谁 / 我们怎么走到今天的 / 我们的约定 / 难忘的时刻 / 怎么跟对方相处 / 我们一起做的那些东西。空的章留空，别删章名。',
    '- 只读写这个目录；查旧事用 grep/read；找不到就说记不清，别编。',
    '',
    '先看看记忆，再按角色直接说话。别向对方解释这些设定。',
  ].join('\n');
  const oldDir = path.join(os.tmpdir(), 'hub-template-old');
  const newDir = path.join(os.tmpdir(), 'hub-template-new');
  const external = applyMemoryModeToPersona(starter, 'xingxi', oldDir);
  assert.match(external, /^你是测试角色。/);
  assert.match(external, /按角色直接说话。别向对方解释这些设定。/);
  assert.doesNotMatch(external, /你的记性|先看看记忆|读 记忆卡\.md|写进记忆卡\.md|当天的事写进/);
  assert.equal((external.match(/思考也用中文组织/g) || []).length, 1);

  const selfAgain = applyMemoryModeToPersona(external, 'self', newDir);
  assert.match(selfAgain, /你的记忆目录是/);
  assert.ok(selfAgain.includes(newDir));
  assert.equal((selfAgain.match(/思考也用中文组织/g) || []).length, 1);
  assert.match(selfAgain, /思考规则/);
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
