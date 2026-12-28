// 角色簿 — local private copy: default memory mode xingxi + pwsh come from profile config.
// One editable roster for DSH character presets and their memory folders.
// Host half: reads/writes characters.json, registers each enabled character as
// a live agent preset, serves the settings page over a same-origin HTTP route,
// and exposes the same operations as Agent tools.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import {
  PRESET_MODES, pureCapabilities, effectivePresetMode, normalizeCapabilities,
  ensurePresetBundleDir, readPresetBundleName, renderPresetBundle, isBuiltinPresetMode,
} from './native-presets.js';

export const name = 'character-hub';
// Cold-start order is arbitrary. Declaring these lets Cordis wait until the
// services are ready before calling apply(); without it the property access
// throws "cannot get property ... without inject" on restart.
export const inject = ['agentPresets', 'tools', 'webServer'];

const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh');
const DEFAULT_DATA_FILE = join(DSH_HOME, 'character-hub', 'characters.json');
const RESERVED = new Set(['standard', 'chat', 'ptc', 'minimal', 'cordis', 'roleplay']);
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ROUTE = '/dsh-character-hub';
const TOOL_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: { ok: { type: 'boolean' }, text: { type: 'string' } },
  },
  render(_args, value) {
    return [{ type: 'text', text: String((value && value.text) || '') }];
  },
};
const ok = (text) => ({ ok: true, text: String(text) });
const fail = (text) => ({ ok: false, text: String(text) });

// Eight-chapter starter card for new characters. A stable shape makes memory
// cards easy to read, edit, diff and back up.
const EMPTY_MEMORY_CARD = [
  '## 一｜我是谁', '', '（还没有。等以后慢慢清楚，再写成一段自己的话。）', '',
  '## 二｜我是怎么说话的', '', '### 2.1 我说话的方式', '', '（还没有。）', '',
  '### 2.2 说话准则', '', '（还没有。）', '',
  '## 三｜对方是谁', '', '（还没有。头一回见的人，聊过了再把名字、口味、忌口和习惯记在这里。）', '',
  '## 四｜我们怎么走到今天的', '', '（还没有。）', '',
  '## 五｜我们的约定', '', '（还没有。答应过的事记在这里。）', '',
  '## 六｜难忘的时刻', '', '（还没有。）', '',
  '## 七｜怎么跟对方相处', '', '（还没有。）', '',
  '## 八｜我们一起做的那些东西', '', '（还没有。）', '',
].join('\n');

const MEMORY_MODES = new Set(['self', 'xingxi']);
const MEMORY_MODE_LABELS = { self: '自己记', xingxi: '搭配星汐' };
const PRESET_MODE_LABELS = {
  pure: '纯角色', custom: '自定义', standard: '标准模式', chat: '聊天模式',
  ptc: 'PTC 模式', minimal: '极简模式', cordis: '创造模式',
};
const IMPORT_MEMORY_HEADING = '## 你的记忆（角色簿导入时自动补上）';
const NEW_TEMPLATE_MEMORY_HEADING = '## 你的记性';
const NEW_TEMPLATE_CLOSING = '先看看记忆，再按角色直接说话。别向对方解释这些设定。';
const NEW_TEMPLATE_NEUTRAL_CLOSING = '按角色直接说话。别向对方解释这些设定。';

function effectiveMemoryMode(c, defaultMemoryMode = 'self') {
  return c && MEMORY_MODES.has(c.memoryMode) ? c.memoryMode : defaultMemoryMode;
}

function memoryModeLabel(mode) {
  return MEMORY_MODE_LABELS[mode] || MEMORY_MODE_LABELS.self;
}

function presetModeLabel(mode) {
  return PRESET_MODE_LABELS[mode] || PRESET_MODE_LABELS.pure;
}

function importMemoryBlock(memoryDir) {
  return '---\n\n'
    + IMPORT_MEMORY_HEADING + '\n'
    + `你的记忆目录是 ${memoryDir}。\n`
    + '- 每次新会话先用文件工具读这个目录里的 记忆卡.md，再看 日记/ 里按文件名最新的几篇；如果目录里有 交接条.md，也先读。\n'
    + '- 当天的事写进 日记/YYYY-MM-DD.md（没有就新建）；重要的人、事、约定更新到 记忆卡.md；人设里提到的其他说明文件（比如 场景怎么写.md）照人设里说的按需读。\n'
    + '- 记忆卡.md 按固定八章写：我是谁 / 我是怎么说话的 / 对方是谁 / 我们怎么走到今天的 / 我们的约定 / 难忘的时刻 / 怎么跟对方相处 / 我们一起做的那些东西。没内容的章留空，别删章名。\n'
    + '- 你自己的记忆写在自己的目录里；不要改别的角色目录或记忆系统的内部文件。找不到就说不记得，别编。';
}

// Remove only the memory sections Character Hub itself knows how to generate.
// Hand-written persona text and the independent thinking section are preserved.
function stripAutoMemoryBlocks(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');

  // 0.2.0 UI starter template: "## 你的记性" ... closing line.
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== NEW_TEMPLATE_MEMORY_HEADING) continue;
    let end = i + 1;
    while (end < lines.length && !/^## /.test(lines[end])) end++;
    let close = -1;
    for (let j = i + 1; j < end; j++) {
      if (lines[j].trim() === NEW_TEMPLATE_CLOSING) { close = j; break; }
    }
    if (close < 0) continue;
    if (i + 1 >= lines.length || !/^你的记忆目录[:：]/.test(lines[i + 1].trim())) continue;
    lines.splice(i, close - i + 1, NEW_TEMPLATE_NEUTRAL_CLOSING);
  }

  // 0.2.0 import scaffold: "## 你的记忆（角色簿导入时自动补上）".
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim() !== IMPORT_MEMORY_HEADING) continue;
    if (i + 1 >= lines.length || !/^你的记忆目录是\s/.test(lines[i + 1].trim())) continue;
    let end = i + 1;
    while (end < lines.length && !/^## /.test(lines[end])) end++;
    let start = i;
    let k = i - 1;
    while (k >= 0 && lines[k].trim() === '') k--;
    if (k >= 0 && lines[k].trim() === '---') start = k;
    lines.splice(start, end - start);
    if (start > 0 && start < lines.length && /^## /.test(lines[start]) && lines[start - 1].trim() !== '') {
      lines.splice(start, 0, '');
    }
    i = Math.min(i, start);
  }

  return lines.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Keep the generated memory path in sync with memoryDir when a self-managed
// character is re-saved after the folder changes.
function refreshGeneratedMemoryPath(text, memoryDir) {
  const lines = String(text || '').replace(/（填你的记忆目录）/g, memoryDir).replace(/\r\n?/g, '\n').split('\n');
  let section = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^## /.test(line)) {
      section = line === IMPORT_MEMORY_HEADING || line === NEW_TEMPLATE_MEMORY_HEADING ? line : '';
      continue;
    }
    if (section === IMPORT_MEMORY_HEADING && /^你的记忆目录是\s/.test(line)) {
      lines[i] = `你的记忆目录是 ${memoryDir}。`;
      section = '';
    } else if (section === NEW_TEMPLATE_MEMORY_HEADING && /^你的记忆目录[:：]/.test(line)) {
      lines[i] = `你的记忆目录：${memoryDir}`;
      section = '';
    }
  }
  return lines.join('\n');
}

function withThinkingScaffold(text) {
  let out = String(text || '').trim();
  if (!out.includes('不写「草稿：」')) {
    out += '\n\n## 思考规则（角色簿自动补上）\n'
      + '- 思考也用这个角色的第一人称和口吻直接想，不写「她回应」「这一轮」这种作者旁白。\n'
      + '- 不写「草稿：」，不在思考里预演整段正文，不写「保持简短」「写长一点」「好写」「不好写」「这一轮」「按规则」这类写作安排或审查口吻的话。\n'
      + '- 不替对方决定动作、台词、感受。碰到不想写的内容就跳过，不在思考里反复谈判。\n';
  }
  return ensureChineseThinkingRule(out);
}

export function applyMemoryModeToPersona(text, memoryMode, memoryDir) {
  if (memoryMode === 'xingxi') return withThinkingScaffold(stripAutoMemoryBlocks(text));
  return withRoleScaffold(text, memoryDir);
}

// Append the bits a dedicated (complete: true) preset does not get from the
// default persona: where a self-managed character's memory lives and the
// house thinking discipline. External-memory characters only get the latter.
const CHINESE_THINKING_RULE = '- 思考也用中文组织；必要的路径、代码、工具名保留原文。';
const CHINESE_THINKING_RE = /用中文思考|(?:思考|想事情|想事|推理|心里想)[^\n。；]{0,80}(?:用中文|中文写|中文想|中文组织)/;

// Keep the Chinese-thinking rule in every non-empty persona. New imports get it
// through withRoleScaffold; saves call this too so manually created/edited
// characters are covered. Existing text is never rewritten beyond adding this
// one rule, and repeating a save never duplicates it.
export function ensureChineseThinkingRule(text) {
  const original = String(text || '');
  if (!original.trim() || CHINESE_THINKING_RE.test(original)) return original;
  const heading = '## 思考规则（角色簿自动补上）';
  const at = original.indexOf(heading);
  if (at === -1) return original.replace(/\s+$/, '') + '\n\n' + CHINESE_THINKING_RULE + '\n';
  const sectionStart = at + heading.length;
  const next = original.indexOf('\n## ', sectionStart);
  const sectionEnd = next === -1 ? original.length : next;
  const section = original.slice(sectionStart, sectionEnd);
  const trimmed = section.replace(/\s+$/, '');
  const trail = section.slice(trimmed.length) || '\n';
  return original.slice(0, sectionStart) + trimmed + '\n' + CHINESE_THINKING_RULE + trail + original.slice(sectionEnd);
}

function withRoleScaffold(text, memoryDir) {
  let out = refreshGeneratedMemoryPath(String(text || '').trim(), memoryDir).trim();
  if (!/你的记忆目录|记忆目录是/.test(out)) {
    out += '\n\n' + importMemoryBlock(memoryDir);
  }
  if (!out.includes('不写「草稿：」')) {
    out += '\n\n## 思考规则（角色簿自动补上）\n'
      + '- 思考也用这个角色的第一人称和口吻直接想，不写「她回应」「这一轮」这种作者旁白。\n'
      + '- 不写「草稿：」，不在思考里预演整段正文，不写「保持简短」「写长一点」「好写」「不好写」「这一轮」「按规则」这类写作安排或审查口吻的话。\n'
      + '- 不替对方决定动作、台词、感受。碰到不想写的内容就跳过，不在思考里反复谈判。\n';
  }
  return ensureChineseThinkingRule(out);
}

// Read an existing memory folder's persona file and return an importable draft.
// The original files are only read; everything happens in memory until saved.
export function buildImportPreview(memoryDirRaw, memoryModeRaw = 'self') {
  const memoryDir = resolve(String(memoryDirRaw || '').trim());
  if (!memoryDirRaw || !String(memoryDirRaw).trim()) throw new Error('请填写要导入的记忆文件夹路径');
  if (!existsSync(memoryDir)) throw new Error('这个文件夹不存在：' + memoryDir);
  if (!statSync(memoryDir).isDirectory()) throw new Error('这不是文件夹：' + memoryDir);
  const memoryMode = String(memoryModeRaw || 'self').trim().toLowerCase();
  if (!MEMORY_MODES.has(memoryMode)) throw new Error('记忆方式只能是 self（自己记）或 xingxi（搭配星汐）');

  const names = readdirSync(memoryDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  const known = ['master-profile.md', 'master-profile.txt', '人设.md', '人设.txt', 'persona.md', 'persona.txt'];
  const candidates = [
    ...known,
    ...names.filter((n) => /(档案|人设|persona|profile).*\.(md|txt)$/i.test(n)),
    ...names.filter((n) => /\.(md|txt)$/i.test(n)),
  ];
  let sourceFile = '';
  for (const candidate of candidates) {
    if (!names.includes(candidate)) continue;
    if (/^(记忆卡|交接条|场景怎么写|README|CHANGELOG)/i.test(candidate)) continue;
    sourceFile = candidate;
    break;
  }
  if (!sourceFile) throw new Error('这个文件夹里没找到人设文件（找 master-profile.md / 档案.md / 人设.md / persona.md）');
  const source = readFileSync(join(memoryDir, sourceFile), 'utf8');
  if (!source.trim()) throw new Error('人设文件是空的：' + sourceFile);
  return {
    memoryDir,
    memoryMode,
    name: basename(memoryDir),
    sourceFile,
    persona: applyMemoryModeToPersona(source, memoryMode, memoryDir),
    files: names,
  };
}

// Make a new character usable on day one: folder, starter card, diary folder.
// Never overwrite a file that already exists, so existing characters are safe.
export function ensureMemoryScaffold(memoryDirRaw, name) {
  const memoryDir = resolve(String(memoryDirRaw || '').trim());
  if (!String(memoryDirRaw || '').trim()) throw new Error('记忆目录为空');
  mkdirSync(memoryDir, { recursive: true });
  const card = join(memoryDir, '记忆卡.md');
  try {
    // wx = create only. A concurrent save or an externally created card is
    // never overwritten; EEXIST simply means someone already did the job.
    writeFileSync(card, EMPTY_MEMORY_CARD, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
  }
  mkdirSync(join(memoryDir, '日记'), { recursive: true });
}

function readData(file) {
  if (!existsSync(file)) return { version: 1, characters: [] };
  const raw = readFileSync(file, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.characters)) {
    throw new Error('characters.json 格式不对：顶层要有 characters 数组');
  }
  return { version: 1, characters: parsed.characters };
}

function writeData(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, file);
}

function publicCharacter(c, presetErrors, defaultMemoryMode = 'self') {
  const memoryMode = effectiveMemoryMode(c, defaultMemoryMode);
  const caps = normalizeCapabilities(c.capabilities, pureCapabilities(false));
  return {
    id: c.id,
    name: c.name,
    description: c.description || '',
    persona: applyMemoryModeToPersona(c.persona, memoryMode, c.memoryDir || ''),
    memoryDir: c.memoryDir || '',
    memoryMode,
    presetMode: effectivePresetMode(c),
    capabilities: caps,
    order: typeof c.order === 'number' ? c.order : 50,
    enabled: c.enabled !== false,
    updatedAt: c.updatedAt || null,
    presetError: presetErrors.get(c.id) || null,
  };
}

export async function apply(ctx, config = {}) {
  const dataFile = resolve(String(config.dataFile || DEFAULT_DATA_FILE));
  const dataDir = dirname(dataFile);
  const defaultMemoryMode = config.defaultMemoryMode === 'xingxi' ? 'xingxi' : 'self';
  const enablePwsh = config.enablePwsh === true;
  const presetBundleDir = resolve(String(config.presetBundleDir || join(dataDir, 'presets-bundle')));
  const presetPatchFile = join(presetBundleDir, 'cordis.patch.yml');
  const policyUrl = pathToFileURL(join(presetBundleDir, 'tool-policy.mjs')).href;
  const agentPresets = ctx.agentPresets;
  const tools = ctx.tools;
  const webServer = ctx.webServer;
  const pluginManager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : undefined;
  const skillsDir = (() => {
    try {
      const installDir = process.env.DSH_INSTALL_DIR;
      if (!installDir) return undefined;
      const candidate = resolve(installDir, '..', 'dsh-agent-preset', 'skills');
      return existsSync(candidate) ? candidate : undefined;
    } catch { return undefined; }
  })();

  let loadError = null;
  let data;
  try {
    data = readData(dataFile);
  } catch (error) {
    loadError = String(error?.message || error);
    data = { version: 1, characters: [] };
    ctx.logger?.warn?.('character-hub: cannot read ' + dataFile + ': ' + loadError);
  }

  const presetErrors = new Map();
  const toolDisposers = [];
  let disposed = false;
  let bundleError = null;
  let opChain = Promise.resolve();

  // Every mutation runs through one queue, so a save/delete pair can never
  // interleave its disk write with another's bundle-generation work.
  const enqueue = (task) => {
    const run = opChain.then(task, task);
    opChain = run.then(() => undefined, () => undefined);
    return run;
  };

  const writeStatus = () => {
    try {
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(join(dataDir, 'sync-status.json'), JSON.stringify({
        time: new Date().toISOString(),
        mode: 'native-bundle',
        bundleFile: presetPatchFile,
        presets: data.characters.filter((c) => c.enabled !== false).map((c) => c.id),
        errors: Object.fromEntries(presetErrors),
        loadError,
      }, null, 2) + '\n', 'utf8');
    } catch {}
  };

  function hostToolNames() {
    try {
      if (tools && typeof tools.getAll === 'function') {
        return tools.getAll().map((tool) => tool && tool.name).filter(Boolean);
      }
    } catch {}
    return [];
  }

  async function loadBuiltinSnapshots(modes) {
    const result = {};
    if (!modes.length) return result;
    if (!agentPresets || typeof agentPresets.readDocument !== 'function') {
      throw new Error('agentPresets.readDocument 不可用，无法读取 DSH 内置预设快照');
    }
    const pkgCandidates = [];
    if (process.env.DSH_INSTALL_DIR) pkgCandidates.push(join(process.env.DSH_INSTALL_DIR, 'package.json'));
    if (process.resourcesPath) pkgCandidates.push(join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
    pkgCandidates.push(join(dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
    let YAML;
    let lastYamlError = null;
    for (const pkgFile of pkgCandidates) {
      try { YAML = createRequire(pkgFile)('yaml'); break; } catch (error) { lastYamlError = error; }
    }
    if (!YAML) throw new Error('无法从 DSH 安装目录解析内置模式所需的 YAML 库：' + String(lastYamlError?.message || lastYamlError));
    for (const mode of modes) {
      const doc = await agentPresets.readDocument(mode);
      if (!doc || typeof doc.content !== 'string') throw new Error(`读取不到内置预设 ${mode} 的声明`);
      const parsed = YAML.parse(doc.content, { logLevel: 'silent' });
      if (!Array.isArray(parsed)) throw new Error(`内置预设 ${mode} 的声明不是插件列表`);
      result[mode] = parsed;
    }
    return result;
  }

  async function syncPresets() {
    if (disposed) return;
    presetErrors.clear();
    if (loadError) { bundleError = null; writeStatus(); return; }
    try {
      ensurePresetBundleDir(presetBundleDir);
      const personas = {};
      for (const c of data.characters) {
        const mode = effectiveMemoryMode(c, defaultMemoryMode);
        personas[c.id] = applyMemoryModeToPersona(c.persona || '', mode, c.memoryDir || '');
      }
      const builtinModes = [...new Set(data.characters
        .filter((c) => c.enabled !== false && isBuiltinPresetMode(effectivePresetMode(c)))
        .map((c) => effectivePresetMode(c)))];
      const builtinPlugins = await loadBuiltinSnapshots(builtinModes);
      const patch = renderPresetBundle(data.characters, {
        enablePwsh,
        platform: process.platform,
        policyUrl,
        hostTools: hostToolNames(),
        skillsDir,
        hasProfileContext: Boolean(typeof ctx.get === 'function' ? ctx.get('profileContext') : undefined),
        builtinPlugins,
        personas,
      });
      let previous = '';
      try { previous = readFileSync(presetPatchFile, 'utf8'); } catch {}
      const changed = previous !== patch;
      if (changed) writeFileSync(presetPatchFile, patch, 'utf8');
      if (changed && pluginManager && typeof pluginManager.setBundleEnabled === 'function') {
        try {
          const result = await pluginManager.setBundleEnabled(readPresetBundleName(presetBundleDir), true);
          if (result && result.application && result.application !== 'applied') {
            ctx.logger?.warn?.(`character-hub: native preset bundle reload: ${JSON.stringify(result)}`);
          }
        } catch (error) {
          ctx.logger?.warn?.('character-hub: reload native preset bundle: ' + (error?.message || error));
        }
      }
      bundleError = null;
    } catch (error) {
      bundleError = String(error?.message || error);
      ctx.logger?.warn?.('character-hub: write native preset bundle: ' + bundleError);
      for (const c of data.characters) presetErrors.set(c.id, bundleError);
    }
    writeStatus();
  }

  function findCharacter(id) { return data.characters.find((c) => c.id === id); }

  function coerceCharacter(input, existing) {
    const id = String((existing && existing.id) || input.id || '').trim().toLowerCase();
    if (!ID_RE.test(id)) throw new Error('角色 ID 只能用小写英文、数字和连字符，最长 40 个字符');
    if (RESERVED.has(id)) throw new Error(`「${id}」是内置预设的 ID，不能用`);
    if (existing && input.id && String(input.id).trim().toLowerCase() !== existing.id) throw new Error('不能修改已有角色的 ID');
    const name = input.name !== undefined ? String(input.name).trim() : (existing ? existing.name : '');
    if (!name) throw new Error('角色名称不能为空');
    const description = input.description !== undefined ? String(input.description) : (existing?.description || '');
    const fallbackMode = existing && MEMORY_MODES.has(existing.memoryMode)
      ? existing.memoryMode
      : defaultMemoryMode;
    const memoryModeInput = input.memoryMode !== undefined && String(input.memoryMode).trim() !== ''
      ? String(input.memoryMode).trim().toLowerCase()
      : fallbackMode;
    if (!MEMORY_MODES.has(memoryModeInput)) {
      throw new Error('记忆方式只能是 self（自己记）或 xingxi（搭配星汐）');
    }
    const memoryMode = memoryModeInput;
    const presetModeInput = input.presetMode !== undefined && String(input.presetMode).trim() !== ''
      ? String(input.presetMode).trim().toLowerCase()
      : (existing && PRESET_MODES.has(existing.presetMode) ? existing.presetMode : 'pure');
    if (!PRESET_MODES.has(presetModeInput)) {
      throw new Error('预设模式只能是 pure、custom、standard、chat、ptc、minimal 或 cordis（创造模式）');
    }
    const presetMode = presetModeInput;
    const fallbackCapabilities = existing && existing.capabilities
      ? normalizeCapabilities(existing.capabilities, pureCapabilities(enablePwsh))
      : pureCapabilities(enablePwsh);
    const capabilities = normalizeCapabilities(input.capabilities, fallbackCapabilities);
    const rawMemoryDir = input.memoryDir !== undefined && String(input.memoryDir).trim() !== ''
      ? String(input.memoryDir).trim()
      : (existing?.memoryDir || resolve(dataDir, 'memory', id));
    if (!isAbsolute(rawMemoryDir)) throw new Error('记忆目录请填绝对路径，例如 C:\\Users\\you\\memory\\my-character');
    const memoryDir = resolve(rawMemoryDir);
    const personaSource = input.persona !== undefined ? String(input.persona) : (existing ? existing.persona : '');
    if (input.enabled !== false && !personaSource.trim()) throw new Error('启用中的角色必须有人设文本');
    const persona = applyMemoryModeToPersona(personaSource, memoryMode, memoryDir);
    let order = input.order !== undefined ? Number(input.order) : (existing?.order ?? 50);
    if (!Number.isFinite(order)) order = 50;
    return {
      id, name, description, persona, memoryDir, memoryMode, presetMode, capabilities, order,
      enabled: input.enabled !== undefined ? input.enabled !== false : (existing ? existing.enabled !== false : true),
      updatedAt: new Date().toISOString(),
    };
  }

  async function saveCharacterNow(input, options = {}) {
    if (loadError) throw new Error('角色簿数据读取失败，为防覆盖已暂停写入：' + loadError);
    if (!input || typeof input !== 'object') throw new Error('缺少角色数据');
    const id = String(input.id || '').trim().toLowerCase();
    const existing = id ? findCharacter(id) : undefined;
    if (options.createOnly && existing) {
      throw new Error(`角色 ID「${id}」已经存在。新建要用一个新 ID；要修改已有角色请直接编辑它。`);
    }
    const previousMode = existing ? effectiveMemoryMode(existing, defaultMemoryMode) : null;
    const next = coerceCharacter(input, existing);
    const nextData = existing
      ? { version: 1, characters: data.characters.map((c) => (c.id === id ? { ...next } : c)) }
      : { version: 1, characters: [...data.characters, { ...next }] };
    let memoryWarning = null;
    if (next.memoryMode === 'self') {
      try {
        // Only self-managed characters get their folder, starter card and
        // diary folder. External-memory characters are path-only.
        ensureMemoryScaffold(next.memoryDir, next.name);
      } catch (error) {
        memoryWarning = String(error?.message || error);
        ctx.logger?.warn?.('character-hub: prepare memory folder: ' + memoryWarning);
      }
    }
    // Write first; only adopt the new in-memory data after the disk write
    // succeeds, so a failed save never leaks into later reads or saves.
    writeData(dataFile, nextData);
    data = nextData;
    await syncPresets();
    const result = { ...next };
    if (bundleError) result.bundleWarning = bundleError;
    if (memoryWarning) result.memoryWarning = memoryWarning;
    if (existing && previousMode !== next.memoryMode) {
      result.modeChanged = true;
      result.previousMode = previousMode;
    }
    return result;
  }

  function saveCharacter(input, options = {}) {
    return enqueue(() => saveCharacterNow(input, options));
  }

  async function deleteCharacterNow(id) {
    if (loadError) throw new Error('角色簿数据读取失败，为防覆盖已暂停写入：' + loadError);
    if (!findCharacter(id)) throw new Error('没有这个角色：' + id);
    const nextData = { version: 1, characters: data.characters.filter((c) => c.id !== id) };
    writeData(dataFile, nextData);
    data = nextData;
    await syncPresets();
    presetErrors.delete(id);
  }

  function deleteCharacter(id) {
    return enqueue(() => deleteCharacterNow(id));
  }

  // ── Agent tools ───────────────────────────────────────────────────────────
  if (tools && typeof tools.register === 'function') {
    const register = (definition) => {
      const handle = tools.register(definition);
      if (typeof handle === 'function') toolDisposers.push(handle);
      else if (handle && typeof handle.dispose === 'function') toolDisposers.push(() => handle.dispose());
    };

    register({
      name: 'character_hub_list',
      description: '列出角色簿里的角色：ID、名字、记忆方式（自己记 self / 搭配星汐 xingxi）、预设模式（pure=纯角色，custom=自定义，standard=标准模式，chat=聊天模式，ptc=PTC 模式，minimal=极简模式，cordis=创造模式）、记忆目录、启用状态和预设是否有错。角色簿与设置里的「角色簿」页面是同一份数据。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: TOOL_OUTPUT,
      async execute() {
        if (loadError) return fail('角色簿数据读取失败，为防覆盖已暂停写入：' + loadError);
        if (!data.characters.length) return ok('角色簿还是空的。');
        let healthNote = '';
        if (agentPresets && typeof agentPresets.list === 'function') {
          try {
            const rows = await agentPresets.list();
            const byId = new Map(rows.map((row) => [row.id, row]));
            const problems = data.characters
              .filter((c) => c.enabled !== false)
              .map((c) => {
                const row = byId.get(c.id);
                if (!row) return `${c.id}：没有出现在预设列表里`;
                if (row.broken) return `${c.id}：${row.broken}`;
                return null;
              })
              .filter(Boolean);
            if (problems.length) {
              healthNote = '\n预设激活问题：\n' + problems.join('\n');
            }
          } catch (error) {
            healthNote = '\n读取预设健康状态失败：' + String(error?.message || error);
          }
        }
        const lines = data.characters
          .slice().sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
          .map((c) => {
            const e = presetErrors.get(c.id);
            const mode = effectiveMemoryMode(c, defaultMemoryMode);
            return `${c.id}｜${c.name}｜${c.enabled === false ? '停用' : '启用'}｜记忆方式：${memoryModeLabel(mode)}（${mode}）｜预设模式：${presetModeLabel(effectivePresetMode(c))}（${effectivePresetMode(c)}）｜记忆目录：${c.memoryDir}${e ? '｜预设错误：' + e : ''}`;
          });
        return ok(`角色簿（${data.characters.length} 个）：\n${lines.join('\n')}${healthNote}`);
      },
    });

    register({
      name: 'character_hub_get',
      description: '读取角色簿里一个角色的完整记录：显示名、描述、人设全文、记忆方式（self=自己记，xingxi=搭配星汐）、预设模式（pure、custom、standard、chat、ptc、minimal、cordis）、能力勾选（capabilities）、记忆目录、排序、启用状态。',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: '角色 ID（例如 my-character）' } },
        required: ['id'], additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      async execute(args) {
        if (loadError) return fail('角色簿数据读取失败，为防覆盖已暂停写入：' + loadError);
        const c = findCharacter(String(args?.id || ''));
        if (!c) return fail('没有这个角色：' + String(args?.id || ''));
        return ok(JSON.stringify(publicCharacter(c, presetErrors, defaultMemoryMode), null, 2));
      },
    });

    register({
      name: 'character_hub_save',
      description: `新建或修改角色簿里的角色，并重新生成原生 Agent 预设 bundle（不再由角色簿运行时临时注册）。已有角色只需传 id 和要改的字段；新角色需要 id、name、persona，memoryDir 省略时用 ${join(dataDir, 'memory', '<id>')}。memoryMode 可选 self（自己记）或 xingxi（搭配星汐）：self 会补上自己读写记忆卡和日记的提示，并在保存时准备 memoryDir 目录、日记/ 和空白 记忆卡.md（已有文件绝不覆盖）；xingxi 只保存路径，不补自写提示，也不创建或改写任何记忆文件。presetMode 可选 pure（纯角色）、custom（自定义）、standard（标准模式）、chat（聊天模式）、ptc（PTC 模式）、minimal（极简模式）、cordis（创造模式）；后五种是复制 DSH 当前内置预设的快照，只把人设换成该角色，升级后需要重新保存生成。capabilities 是布尔对象，可在 custom 下勾选 fileTools、fsSearch、pwsh、time、agentInstructions、skills、web、subagents、extras、xingxi。改完后的新会话生效；已经开着的会话仍保留旧设定。`,
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '角色 ID：小写英文、数字、连字符' },
          name: { type: 'string', description: '显示名（会出现在新会话的预设列表里）' },
          description: { type: 'string', description: '预设列表里的一句说明' },
          persona: { type: 'string', description: '完整的人设/系统提示词' },
          memoryDir: { type: 'string', description: '这个角色的记忆目录绝对路径' },
          memoryMode: { type: 'string', enum: ['self', 'xingxi'], description: '记忆方式：self=自己记（保留自读自写提示和记忆文件脚手架）；xingxi=搭配星汐（只存路径，不注入自写提示，不创建/改写记忆文件）' },
          presetMode: { type: 'string', enum: ['pure', 'custom', 'standard', 'chat', 'ptc', 'minimal', 'cordis'], description: '预设模式：pure=纯角色（推荐）；custom=自定义能力；standard=标准模式；chat=聊天模式；ptc=PTC 模式；minimal=极简模式；cordis=创造模式。后五种复制 DSH 当前内置预设的工具/上下文，把系统人设换成这个角色，是快照不会自动跟随升级。' },
          capabilities: {
            type: 'object',
            description: '能力勾选；可只传要改的布尔字段。fileTools=文件读写；fsSearch=文件搜索；pwsh=终端；time=时间上下文；agentInstructions=全局AGENTS.md；skills=技能目录与技能工具；web=网页搜索/抓取；subagents=子代理；extras=问答/待办/目标工具；xingxi=允许星汐工具',
            properties: {
              fileTools: { type: 'boolean' }, fsSearch: { type: 'boolean' }, pwsh: { type: 'boolean' },
              time: { type: 'boolean' }, agentInstructions: { type: 'boolean' }, skills: { type: 'boolean' },
              web: { type: 'boolean' }, subagents: { type: 'boolean' }, extras: { type: 'boolean' },
              xingxi: { type: 'boolean' },
            },
            additionalProperties: false,
          },
          order: { type: 'number', description: '预设列表里的排序，小的在前' },
          enabled: { type: 'boolean', description: 'false 就把该角色从预设列表暂时隐去' },
        },
        required: ['id'], additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      async execute(args) {
        try {
          const c = await saveCharacter(args || {});
          const err = presetErrors.get(c.id);
          return ok(`已保存「${c.name}」（${c.id}）。`
            + `\n记忆方式：${memoryModeLabel(c.memoryMode)}（${c.memoryMode}）`
            + `\n预设模式：${presetModeLabel(c.presetMode)}（${c.presetMode}）`
            + (c.memoryMode === 'xingxi' ? '\n角色簿只保存记忆目录路径；请自行安装星汐，并在星汐→星坊把当前会话绑定到这个目录。' : '')
            + (c.modeChanged ? `\n记忆方式已从「${memoryModeLabel(c.previousMode)}」切换为「${memoryModeLabel(c.memoryMode)}」，角色簿已同步自动记忆说明。` : '')
            + (err ? `\n但原生预设 bundle 写入失败：${err}` : `\n已写入原生预设 bundle；新会话可选「${c.name}」预设（已开着的会话保留旧设定）。`)
            + (c.memoryWarning ? `\n记忆目录未能准备：${c.memoryWarning}` : ''));
        } catch (error) { return fail(String(error?.message || error)); }
      },
    });

    register({
      name: 'character_hub_delete',
      description: '从角色簿删除一个角色并从原生预设 bundle 移除它的预设。不会删除这个角色的记忆文件或人设源文件。',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'], additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      async execute(args) {
        try { await deleteCharacter(String(args?.id || '')); return ok('已从角色簿移除：' + String(args?.id || '')); }
        catch (error) { return fail(String(error?.message || error)); }
      },
    });
  } else {
    ctx.logger?.warn?.('character-hub: tools service unavailable');
  }

  // ── HTTP API for the settings section ────────────────────────────────────
  const sendJson = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buf.length;
      if (size > 2 * 1024 * 1024) { tooLarge = true; chunks.length = 0; return; }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (tooLarge) { rejectBody(new Error('请求太大（上限 2 MB）')); return; }
      try {
        // Buffer.concat first: a Chinese character split across two TCP
        // chunks must be decoded as one UTF-8 sequence, not per chunk.
        const text = Buffer.concat(chunks).toString('utf8');
        resolveBody(text ? JSON.parse(text) : {});
      } catch { rejectBody(new Error('请求不是合法 JSON')); }
    });
    req.on('error', rejectBody);
  });

  const handler = async (req, res) => {
    // webServer.register defaults to auth: 'required', so the host route
    // rejects unauthenticated requests before this handler runs.
    if (disposed) { sendJson(res, 503, { ok: false, error: '角色簿正在重新加载，请稍后再试' }); return; }
    let pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    try { pathname = decodeURIComponent(pathname); } catch {}
    try {
      if (req.method === 'GET' && pathname === ROUTE + '/api/state') {
        if (loadError) {
          sendJson(res, 500, { ok: false, error: '角色簿数据读取失败，为防覆盖已暂停写入：' + loadError });
          return;
        }
        sendJson(res, 200, {
          ok: true, dataFile, defaultMemoryMode,
          bundleFile: presetPatchFile,
          defaultCapabilities: pureCapabilities(enablePwsh),
          characters: data.characters.slice().sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).map((c) => publicCharacter(c, presetErrors, defaultMemoryMode)),
        });
        return;
      }
      if (req.method === 'POST' && pathname === ROUTE + '/api/save') {
        const body = await readBody(req);
        const saved = await saveCharacter(body && body.character ? body.character : body, { createOnly: Boolean(body && body.createOnly) });
        sendJson(res, 200, {
          ok: true, id: saved.id,
          memoryWarning: saved.memoryWarning || null,
          bundleWarning: saved.bundleWarning || null,
          modeChanged: Boolean(saved.modeChanged),
          previousMode: saved.previousMode || null,
          defaultMemoryMode,
          bundleFile: presetPatchFile,
          characters: data.characters.slice().sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).map((c) => publicCharacter(c, presetErrors, defaultMemoryMode)),
        });
        return;
      }
      if (req.method === 'POST' && pathname === ROUTE + '/api/import-preview') {
        const body = await readBody(req);
        const preview = buildImportPreview(body?.memoryDir || body?.path || '', body?.memoryMode || defaultMemoryMode);
        sendJson(res, 200, { ok: true, ...preview });
        return;
      }
      if (req.method === 'POST' && pathname === ROUTE + '/api/delete') {
        const body = await readBody(req);
        await deleteCharacter(String(body?.id || ''));
        sendJson(res, 200, { ok: true, defaultMemoryMode, characters: data.characters.slice().sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).map((c) => publicCharacter(c, presetErrors, defaultMemoryMode)) });
        return;
      }
      sendJson(res, 404, { ok: false, error: 'not found' });
    } catch (error) {
      sendJson(res, 400, { ok: false, error: String(error?.message || error) });
    }
  };

  if (webServer && typeof webServer.register === 'function') {
    ctx.effect(() => webServer.register({ kind: 'prefix', path: ROUTE, handler }));
  } else {
    ctx.logger?.warn?.('character-hub: webServer service unavailable; settings API not served');
  }

  ctx.effect(() => () => {
    disposed = true;
    for (const fn of toolDisposers.splice(0)) { try { fn(); } catch {} }
    // Let an in-flight save finish its data + bundle write before disposing.
    return opChain.then(() => undefined, () => undefined);
  });

  await enqueue(syncPresets);
}
