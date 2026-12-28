// 角色簿 — Web half. A settings.section page that edits the same roster and
// personas the Host tools use. Uses plain React.createElement (no build step).
window.__ModuleLoader__.load({
  id: 'dsh-character-hub',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;
    const API = '/dsh-character-hub/api';
    const SUPPORT_URL = 'https://ifdian.net/a/DeepDeep';
    const FEEDBACK_URL = 'https://github.com/DeepSeek-fish/dsh-character-hub/issues/new/choose';
    const MEMORY_MODE_LABELS = { self: '自己记', xingxi: '搭配星汐' };
    const PRESET_MODE_LABELS = {
      pure: '纯角色', custom: '自定义', standard: '标准模式', chat: '聊天模式',
      ptc: 'PTC 模式', minimal: '极简模式', cordis: '创造模式',
    };
    const CAPABILITY_OPTIONS = [
      ['fileTools', '文件读写（read / write / edit）'],
      ['fsSearch', '文件搜索（找旧记录）'],
      ['time', '轻量时间上下文（日期、时区、间隔）'],
      ['xingxi', '允许星汐工具（xingxi / xingxi_read）'],
      ['pwsh', '终端 pwsh'],
      ['agentInstructions', '全局 AGENTS.md'],
      ['skills', '技能目录与 skill 工具'],
      ['web', '网页搜索 / 抓取'],
      ['subagents', '子代理工具'],
      ['extras', '问答 / 待办 / 目标工具'],
    ];

    function memoryModeLabel(mode) {
      return MEMORY_MODE_LABELS[mode] || MEMORY_MODE_LABELS.self;
    }

    function presetModeLabel(mode) {
      return PRESET_MODE_LABELS[mode] || PRESET_MODE_LABELS.pure;
    }

    function newCharId() {
      const bytes = new Uint8Array(6);
      const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
      if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
      else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      return 'char-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    const CSS = `
.chub-root{display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55;min-width:0}
.chub-title{margin:0;font-size:19px;font-weight:740;letter-spacing:-.3px;color:var(--dsw-alias-label-primary)}
.chub-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.chub-support{display:inline-flex;align-items:center;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);border-radius:999px;padding:2px 8px;font-size:11.5px;line-height:1.5;text-decoration:none;white-space:nowrap;cursor:pointer}
.chub-support:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.chub-sub{margin:0;font-size:12.5px;line-height:1.65;color:var(--dsw-alias-label-secondary);max-width:78ch}
.chub-cols{display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap}
.chub-list{flex:0 0 200px;display:flex;flex-direction:column;gap:6px;min-width:170px}
.chub-item{text-align:left;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:8px 10px;cursor:pointer;font:inherit;display:flex;flex-direction:column;gap:2px}
.chub-item:hover{background:var(--dsw-alias-bg-layer-2)}
.chub-item.active{border-color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 10%,var(--dsw-alias-bg-layer-1))}
.chub-name{font-weight:650}
.chub-meta{font-size:11.5px;color:var(--dsw-alias-label-tertiary);word-break:break-all}
.chub-editor{flex:1 1 460px;min-width:280px;display:flex;flex-direction:column;gap:10px}
.chub-field{display:flex;flex-direction:column;gap:4px}
.chub-label{font-size:12px;font-weight:640;color:var(--dsw-alias-label-primary)}
.chub-hint{font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary)}
.chub-import{display:flex;flex-direction:column;gap:6px;margin-top:2px}
.chub-input,.chub-area{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:7px 9px;font:inherit;box-sizing:border-box;width:100%}
.chub-input:focus-visible,.chub-area:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}
.chub-area{resize:vertical;line-height:1.6}
.chub-persona{min-height:420px;font-family:inherit;white-space:pre-wrap}
.chub-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.chub-grow{flex:1 1 160px}
.chub-small{flex:0 0 110px}
.chub-btn{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 12px;font:inherit;cursor:pointer}
.chub-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.chub-btn:disabled{opacity:.55;cursor:default}
.chub-btn.primary{border-color:transparent;color:#fff;background:var(--dsw-alias-state-business-primary)}
.chub-btn.danger{color:var(--dsw-alias-state-error-primary)}
.chub-ok{font-size:12px;color:var(--dsw-alias-state-success-primary);white-space:pre-wrap}
.chub-bad{font-size:12px;line-height:1.55;color:var(--dsw-alias-state-error-primary);white-space:pre-wrap}
.chub-box{border:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 55%,transparent);border-radius:9px;padding:10px 12px}
.chub-foot{font-size:11.5px;color:var(--dsw-alias-label-tertiary);word-break:break-all}
.chub-link{color:var(--dsw-alias-state-business-primary);text-decoration:underline;text-underline-offset:2px}
.chub-check{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}
`;

    function blankPersona(name, memoryDir, memoryMode = 'self') {
      const lines = [
        '你是' + (name || '……') + '。',
        '',
        '## 你是谁',
        '- 名字、年龄、身份：',
        '- 样子：',
        '- 性子：',
        '- 说话方式：',
        '',
        '## 你怎么想',
        '- 思考里也用「我」想眼前的事，想下一句要回什么。不写「草稿：」「这一轮」「保持简短」「写长一点」「好写」「不写细节」这类写稿子的话，不把整段回复先在思考里预演一遍。',
        '- 不替对方决定动作、台词、感受。',
      ];
      if (memoryMode === 'self') {
        lines.push(
          '',
          '## 你的记性',
          '你的记忆目录：' + (memoryDir || '（填你的记忆目录）'),
          '- 新会话先读 记忆卡.md，再看 日记/ 里最新的 .md；没有就当第一次见。',
          '- 聊到要紧事、对方说了重要的事，或对方说「记一下」时，用 read/write 写进记忆卡.md 或 日记/YYYY-MM-DD.md，不必每轮都写。',
          '- 记忆卡.md 按固定八章写：我是谁 / 我是怎么说话的 / 对方是谁 / 我们怎么走到今天的 / 我们的约定 / 难忘的时刻 / 怎么跟对方相处 / 我们一起做的那些东西。空的章留空，别删章名。',
          '- 只读写这个目录；查旧事用 grep/read；找不到就说记不清，别编。',
          '',
          '先看看记忆，再按角色直接说话。别向对方解释这些设定。',
        );
      } else {
        lines.push('', '按角色直接说话。别向对方解释这些设定。');
      }
      return lines.join('\n');
    }

    function PageTitle() {
      return h('div', { className: 'chub-head' },
        h('h2', { className: 'chub-title' }, '角色簿'),
        h('a', {
          className: 'chub-support', href: SUPPORT_URL, target: '_blank', rel: 'noopener noreferrer',
          title: '在爱发电支持作者',
        }, '支持作者'),
      );
    }

    function SettingsPage() {
      const [chars, setChars] = useState([]);
      const [dataFile, setDataFile] = useState('');
      const [bundleFile, setBundleFile] = useState('');
      const [defaultMemoryMode, setDefaultMemoryMode] = useState('self');
      const [defaultCapabilities, setDefaultCapabilities] = useState({
        fileTools: true, fsSearch: true, pwsh: false, time: true, agentInstructions: false,
        skills: false, web: false, subagents: false, extras: false, xingxi: true,
      });
      const [selectedId, setSelectedId] = useState('');
      const [draft, setDraft] = useState(null);
      const [newMode, setNewMode] = useState(false);
      const [loading, setLoading] = useState(true);
      const [busy, setBusy] = useState(false);
      const [dirty, setDirty] = useState(false);
      const [error, setError] = useState('');
      const [notice, setNotice] = useState('');
      const [importing, setImporting] = useState(false);
      const [importPath, setImportPath] = useState('');
      const requestSeq = useRef(0);

      const applyState = useCallback((list, preferId) => {
        setChars(list);
        let next = null;
        if (preferId) next = list.find((c) => c.id === preferId) || null;
        if (!next) next = list[0] || null;
        setSelectedId(next ? next.id : '');
        setNewMode(false);
        setDraft(next ? { ...next } : null);
        setDirty(false);
      }, []);

      const load = useCallback(async (keepSelection) => {
        const seq = ++requestSeq.current;
        setBusy(true); setLoading(true); setError(''); setNotice('');
        try {
          const response = await fetch(API + '/state', { cache: 'no-store' });
          const json = await response.json();
          if (!json.ok) throw new Error(json.error || '读取失败');
          if (seq !== requestSeq.current) return;
          setDataFile(json.dataFile || '');
          setBundleFile(json.bundleFile || '');
          setDefaultMemoryMode(json.defaultMemoryMode === 'xingxi' ? 'xingxi' : 'self');
          if (json.defaultCapabilities) setDefaultCapabilities(json.defaultCapabilities);
          applyState(json.characters || [], keepSelection ? selectedId : '');
        } catch (e) {
          if (seq !== requestSeq.current) return;
          setError('读取角色簿失败：' + String(e && e.message || e));
        } finally {
          if (seq === requestSeq.current) { setBusy(false); setLoading(false); }
        }
      }, [applyState, selectedId]);

      useEffect(() => { load(false); }, []);

      const confirmDiscard = () => !dirty || window.confirm('有还没保存的修改，确定丢掉？');

      const select = (id) => {
        if (busy) return;
        if (!confirmDiscard()) return;
        const c = chars.find((x) => x.id === id);
        if (!c) return;
        setSelectedId(id); setNewMode(false); setDraft({ ...c });
        setImporting(false); setImportPath('');
        setDirty(false); setNotice(''); setError('');
      };

      const startNew = () => {
        if (busy) return;
        if (!confirmDiscard()) return;
        const id = newCharId();
        setSelectedId(''); setNewMode(true);
        const mode = defaultMemoryMode === 'xingxi' ? 'xingxi' : 'self';
        setDraft({
          id, name: '', description: '', persona: blankPersona('', '', mode),
          memoryMode: mode, presetMode: 'pure', capabilities: { ...defaultCapabilities },
          memoryDir: '', order: 50, enabled: true, presetError: null,
        });
        setImporting(false); setImportPath('');
        setDirty(true); setNotice(''); setError('');
      };

      const change = (key, value) => {
        setDraft((d) => {
          if (!d) return d;
          const next = { ...d, [key]: value };
          if (key === 'presetMode') {
            if (value === 'pure') next.capabilities = { ...defaultCapabilities };
            else if (!next.capabilities) next.capabilities = { ...defaultCapabilities };
          }
          if (newMode && key === 'memoryMode') {
            const oldTemplate = blankPersona(d.name, d.memoryDir, d.memoryMode || 'self');
            if (String(d.persona || '') === oldTemplate) next.persona = blankPersona(d.name, d.memoryDir, value);
          }
          // New character template: typing a memory folder replaces the
          // placeholder path in the persona so she actually knows where to look.
          if (newMode && key === 'memoryDir' && (d.memoryMode || 'self') === 'self') {
            const oldNeedle = String(d.memoryDir || '').trim() || '（填你的记忆目录）';
            const newNeedle = String(value || '').trim() || '（填你的记忆目录）';
            if (oldNeedle !== newNeedle) next.persona = String(d.persona || '').split(oldNeedle).join(newNeedle);
          }
          return next;
        });
        setDirty(true); setNotice('');
      };

      const changeCapability = (key, checked) => {
        if (!draft) return;
        change('capabilities', { ...(draft.capabilities || {}), [key]: Boolean(checked) });
      };

      const importFromFolder = async () => {
        if (busy) return;
        const path = importPath.trim();
        if (!path) { setError('请填写要导入的记忆文件夹路径'); return; }
        if (!confirmDiscard()) return;
        setBusy(true); setError(''); setNotice('');
        try {
          const response = await fetch(API + '/import-preview', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ memoryDir: path, memoryMode: defaultMemoryMode }),
          });
          const json = await response.json();
          if (!json.ok) throw new Error(json.error || '读取失败');
          const id = newCharId();
          setSelectedId(''); setNewMode(true);
          setDraft({
            id, name: json.name || '', description: '从记忆文件夹导入',
            persona: json.persona || '', memoryDir: json.memoryDir || path,
            memoryMode: json.memoryMode || defaultMemoryMode,
            presetMode: 'pure', capabilities: { ...defaultCapabilities },
            order: 60, enabled: true, presetError: null,
          });
          setImporting(false); setImportPath('');
          setDirty(true);
          const importMode = json.memoryMode || defaultMemoryMode;
          setNotice('已读取「' + json.sourceFile + '」生成人设。当前记忆方式：' + memoryModeLabel(importMode)
            + (importMode === 'xingxi' ? '（不补自己读写的记忆说明，只补思考规则）' : '（补上记忆与思考规则）')
            + '。检查后点「保存并应用」；ID 可以改成好记的，比如 my-character。');
        } catch (e) {
          setError('导入失败：' + String(e && e.message || e));
        } finally { setBusy(false); }
      };

      const save = async () => {
        if (!draft || busy) return;
        const wantedId = String(draft.id || '').trim().toLowerCase();
        if (newMode && chars.some((c) => c.id === wantedId)) {
          setError('角色 ID「' + wantedId + '」已经存在。新建要用一个新的 ID；要修改已有角色，请直接点左边的角色。');
          return;
        }
        setBusy(true); setError(''); setNotice('');
        try {
          const payload = {
            id: draft.id, name: draft.name, description: draft.description,
            persona: draft.persona, memoryDir: draft.memoryDir,
            memoryMode: draft.memoryMode || 'self',
            presetMode: draft.presetMode || 'pure',
            capabilities: draft.capabilities || {},
            order: draft.order, enabled: draft.enabled,
          };
          const response = await fetch(API + '/save', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ character: payload, createOnly: newMode }),
          });
          const json = await response.json();
          if (!json.ok) throw new Error(json.error || '保存失败');
          setChars(json.characters || []);
          const saved = (json.characters || []).find((c) => c.id === json.id);
          setSelectedId(json.id || '');
          setNewMode(false);
          setDraft(saved ? { ...saved } : null);
          setDirty(false);
          if (saved && saved.presetError) setError('已保存到角色簿，但原生预设 bundle 写入失败：' + saved.presetError);
          else if (json.bundleWarning) setError('已保存到角色簿，但原生预设 bundle 写入失败：' + json.bundleWarning);
          else if (json.memoryWarning) setError('已保存到角色簿，但记忆目录没有准备好：' + json.memoryWarning);
          else {
            const savedMode = (saved && saved.memoryMode) || payload.memoryMode;
            const savedPresetMode = (saved && saved.presetMode) || payload.presetMode;
            let message = '已保存并写入原生预设 bundle。记忆方式：' + memoryModeLabel(savedMode) + '（' + savedMode + '）；预设模式：' + presetModeLabel(savedPresetMode) + '。';
            if (json.modeChanged) message += '\n已切换记忆方式，角色簿已同步自动记忆说明；没有删除任何记忆文件。';
            if (savedMode === 'xingxi') message += '\n请自行安装星汐，并在星汐 → 星坊把当前会话绑定到这个记忆目录；角色簿不创建或改写记忆文件。';
            message += '\n原生预设由 DSH 自己加载；角色簿插件以后加载失败也不影响已保存的角色。新开会话选「' + (saved ? saved.name : '') + '」才用新设定；已经开着的会话仍是旧设定。';
            setNotice(message);
          }
        } catch (e) {
          setError('保存失败：' + String(e && e.message || e));
        } finally { setBusy(false); }
      };

      const remove = async () => {
        if (!draft || newMode || busy) return;
        if (!window.confirm('从角色簿移除「' + draft.name + '」并从原生预设 bundle 移除？\n不会删除记忆文件和人设原文。')) return;
        setBusy(true); setError(''); setNotice('');
        try {
          const response = await fetch(API + '/delete', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: draft.id }),
          });
          const json = await response.json();
          if (!json.ok) throw new Error(json.error || '删除失败');
          applyState(json.characters || [], '');
          setNotice('已从角色簿移除。记忆文件没动。');
        } catch (e) {
          setError('删除失败：' + String(e && e.message || e));
        } finally { setBusy(false); }
      };

      if (loading && !draft) {
        return h('div', { className: 'chub-root' }, PageTitle(), h('div', { className: 'chub-hint' }, '读取中…'));
      }

      const list = h('aside', { className: 'chub-list', 'aria-label': '角色列表' },
        chars.length === 0 ? h('div', { className: 'chub-hint' }, '还没有角色。') : chars.map((c) =>
          h('button', {
            key: c.id, type: 'button', className: 'chub-item' + (selectedId === c.id ? ' active' : ''),
            onClick: () => select(c.id), 'aria-pressed': selectedId === c.id, disabled: busy,
            },
            h('span', { className: 'chub-name' }, c.name || c.id),
            h('span', { className: 'chub-meta' }, c.id + ' · ' + presetModeLabel(c.presetMode) + ' · ' + memoryModeLabel(c.memoryMode) + (c.enabled === false ? ' · 停用' : '')),
            c.presetError ? h('span', { className: 'chub-bad' }, '预设错误：' + c.presetError) : null,
          )),
        h('button', { type: 'button', className: 'chub-btn', onClick: startNew, disabled: busy }, '＋ 新增角色'),
        h('button', { type: 'button', className: 'chub-btn', onClick: () => { setImporting((v) => !v); setImportPath(''); setError(''); }, disabled: busy }, importing ? '取消导入' : '从记忆文件夹导入'),
        importing ? h('div', { className: 'chub-import' },
          h('input', {
            className: 'chub-input', value: importPath,
            onChange: (e) => setImportPath(e.target.value),
            placeholder: '粘贴已有记忆文件夹的绝对路径，如 C:\\Users\\you\\memory\\my-character',
            disabled: busy, 'aria-label': '要导入的记忆文件夹路径',
          }),
          h('button', { type: 'button', className: 'chub-btn primary', onClick: importFromFolder, disabled: busy || !importPath.trim() }, busy ? '读取中…' : '读取并填入'),
          h('span', { className: 'chub-hint' }, defaultMemoryMode === 'xingxi'
            ? '会从文件夹里的 master-profile.md / 档案.md / 人设.md 读人设，只补思考规则，不补自己读写记忆的说明（当前默认：搭配星汐）。只读不改原文件。'
            : '会从文件夹里的 master-profile.md / 档案.md / 人设.md 读人设，并补上记忆和思考规则（当前默认：自己记）。只读不改原文件。'),
        ) : null,
      );

      const draftMemoryMode = draft && draft.memoryMode === 'xingxi' ? 'xingxi' : 'self';
      const draftPresetMode = draft && PRESET_MODE_LABELS[draft.presetMode] ? draft.presetMode : 'pure';
      const draftCapabilities = draft && draft.capabilities && typeof draft.capabilities === 'object'
        ? { ...defaultCapabilities, ...draft.capabilities }
        : { ...defaultCapabilities };
      const presetModeHint = draftPresetMode === 'pure'
        ? '纯角色（推荐）：人设 + 文件读写 + 文件搜索 + 轻量时间上下文；默认允许星汐工具；pwsh 按本地默认。结果写入原生预设 bundle，角色簿插件加载失败也能继续用。要逐项开关，请切到「自定义」。'
        : draftPresetMode === 'custom'
          ? '自定义：按下面的勾选生成；未勾选的全局/宿主工具会尽量在这个角色的预设里收窄，其他插件和全局设置不受影响。'
          : `这是复制 DSH 当前「${presetModeLabel(draftPresetMode)}」的完整工具和上下文，再把系统人设换成当前角色。属于快照：DSH 升级后要重新保存生成；不要把它和纯角色混用，一个角色同一时间只选一种模式。`;
      let editor;
      if (!draft) {
        editor = h('div', { className: 'chub-editor chub-box' },
          h('div', { className: 'chub-hint' }, '点左边「新增角色」创建第一个角色。'),
        );
      } else {
        editor = h('div', { className: 'chub-editor' },
          h('div', { className: 'chub-row' },
            h('label', { className: 'chub-field chub-grow' }, h('span', { className: 'chub-label' }, '名字（预设列表里显示的名字）'), h('input', { className: 'chub-input', value: draft.name, onChange: (e) => change('name', e.target.value), placeholder: '例如 阿澈', disabled: busy })),
            h('label', { className: 'chub-field chub-small' }, h('span', { className: 'chub-label' }, '排序'), h('input', { className: 'chub-input', type: 'number', value: draft.order, onChange: (e) => change('order', e.target.value === '' ? 50 : Number(e.target.value)), disabled: busy })),
          ),
          h('label', { className: 'chub-field' }, h('span', { className: 'chub-label' }, 'ID'), h('input', { className: 'chub-input', value: draft.id, onChange: (e) => change('id', e.target.value), disabled: busy || !newMode, placeholder: '小写英文、数字、连字符（如 my-character）' }), !newMode ? h('span', { className: 'chub-hint' }, 'ID 是预设的内部名字，创建后不能改；新角色的 ID 建好后也固定。') : null),
          h('label', { className: 'chub-field' }, h('span', { className: 'chub-label' }, '一句说明'), h('input', { className: 'chub-input', value: draft.description, onChange: (e) => change('description', e.target.value), placeholder: '会显示在预设选择列表里', disabled: busy })),
          h('label', { className: 'chub-field' }, h('span', { className: 'chub-label' }, '记忆方式'),
            h('select', { className: 'chub-input', value: draftMemoryMode, onChange: (e) => change('memoryMode', e.target.value), disabled: busy, 'aria-label': '记忆方式' },
              h('option', { value: 'self' }, '自己记（默认）'),
              h('option', { value: 'xingxi' }, '搭配星汐（外部记忆，可选）'),
            ),
            h('span', { className: 'chub-hint' }, draftMemoryMode === 'xingxi'
              ? '搭配星汐：角色簿只保存记忆目录路径，不补自己读写记忆的提示，不创建或改写记忆文件。需要另行安装星汐，并在星汐 → 星坊把当前会话绑定到这个目录；星汐不是每轮自动注入。'
              : '自己记：保存时补上自己读记忆卡、写日记的提示；如果记忆目录不存在，会自动建好目录、日记/ 和空白 记忆卡.md（已有文件不覆盖）。'),
          ),
          h('label', { className: 'chub-field' }, h('span', { className: 'chub-label' }, '记忆目录'), h('input', { className: 'chub-input', value: draft.memoryDir, onChange: (e) => change('memoryDir', e.target.value), placeholder: '留空 = 数据目录下的 memory/<id>', disabled: busy }), h('span', { className: 'chub-hint' }, draftMemoryMode === 'xingxi'
            ? '只记录路径，不创建或改写记忆文件；请先准备好这个目录，再到星汐 → 星坊按会话绑定。绑定按会话记录，每个新会话都要重新绑。'
            : '保存时如果目录不存在，会自动建好目录、日记/ 和空白 记忆卡.md（已有文件不覆盖）。')),
          h('label', { className: 'chub-field' }, h('span', { className: 'chub-label' }, '预设模式'),
            h('select', { className: 'chub-input', value: draftPresetMode, onChange: (e) => change('presetMode', e.target.value), disabled: busy, 'aria-label': '预设模式' },
              h('option', { value: 'pure' }, '纯角色（推荐）'),
              h('option', { value: 'custom' }, '自定义（高级）'),
              h('option', { value: 'standard' }, '标准模式'),
              h('option', { value: 'chat' }, '聊天模式'),
              h('option', { value: 'ptc' }, 'PTC 模式'),
              h('option', { value: 'minimal' }, '极简模式'),
              h('option', { value: 'cordis' }, '创造模式'),
            ),
            h('span', { className: 'chub-hint' }, presetModeHint),
          ),
          draftPresetMode === 'custom' ? h('div', { className: 'chub-box' },
            h('div', { className: 'chub-label' }, '工具与上下文（高级）'),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '7px' } },
              CAPABILITY_OPTIONS.map(([key, labelText]) => h('label', { key, className: 'chub-check' },
                h('input', { type: 'checkbox', checked: Boolean(draftCapabilities[key]), onChange: (e) => changeCapability(key, e.target.checked), disabled: busy }),
                labelText,
              )),
            ),
            h('span', { className: 'chub-hint' }, '文件/记忆与本地 pwsh 按需保留；星汐工具只在已安装星汐时真正存在。其它 Host 插件工具默认收窄。'),
          ) : null,
          h('label', { className: 'chub-check' }, h('input', { type: 'checkbox', checked: draft.enabled !== false, onChange: (e) => change('enabled', e.target.checked), disabled: busy }), '在预设列表里启用'),
          h('label', { className: 'chub-field' }, h('span', { className: 'chub-label' }, '人设 / 系统提示词'), h('textarea', { className: 'chub-area chub-persona', value: draft.persona, onChange: (e) => change('persona', e.target.value), spellCheck: false, disabled: busy }), h('span', { className: 'chub-hint' }, '整段文字就是这个角色预设的系统提示词。complete 模式只保留角色人设作为系统提示；需要哪些工具和上下文，用上面的「预设模式 / 工具与上下文」选择。改完保存后，新开的会话才用新人设；已经开着的会话仍是旧设定。')),
          h('div', { className: 'chub-row' },
            h('button', { type: 'button', className: 'chub-btn primary', onClick: save, disabled: busy || !dirty }, busy ? '保存中…' : (dirty ? '保存并应用' : '没有未保存的改动')),
            !newMode ? h('button', { type: 'button', className: 'chub-btn danger', onClick: remove, disabled: busy }, '从角色簿移除') : null,
          ),
          error ? h('div', { className: 'chub-bad', role: 'alert' }, error) : null,
          notice ? h('div', { className: 'chub-ok', role: 'status' }, notice) : null,
        );
      }

      return h('div', { className: 'chub-root' },
        PageTitle(),
        h('p', { className: 'chub-sub' }, '每个角色 = 一份完整人设 + 记忆目录 + 记忆方式 + 预设模式。保存后写进原生预设 bundle，由 DSH 自己加载；角色簿插件只是设置工具，加载失败也不影响已保存的角色。'),
        h('div', { className: 'chub-cols' }, list, editor),
        error && !draft ? h('div', { className: 'chub-bad', role: 'alert' }, error) : null,
        error && draft ? null : null,
        h('div', { className: 'chub-foot' }, '数据文件：' + (dataFile || '（读取中）') + '　｜　原生预设 bundle：' + (bundleFile || '（读取中）') + '　｜　记忆文件由所选记忆方式管理；「移除」只删角色簿记录和预设，不删记忆。'),
        h('div', { className: 'chub-foot' },
          h('a', { className: 'chub-link', href: FEEDBACK_URL, target: '_blank', rel: 'noopener noreferrer' }, '反馈与建议'),
          '（GitHub Issues，公开可见；请勿贴人设、记忆内容或账号信息）',
        ),
      );
    }

    function SidebarIcon(props) {
      const size = props && props.size ? props.size : 18;
      const active = !!(props && props.active);
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 4, y: 3, width: 16, height: 18, rx: 3, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, opacity: active ? 1 : 0.8 }),
        h('path', { d: 'M8 3v18', stroke: 'currentColor', strokeWidth: 1.5, opacity: 0.8 }),
        h('path', { d: 'M11 8h6M11 12h6M11 16h4', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', opacity: active ? 1 : 0.65 }),
      );
    }

    function MainPage() {
      return h('div', { style: { padding: '24px 28px', maxWidth: 1080, margin: '0 auto', boxSizing: 'border-box', height: '100%', overflowY: 'auto' } }, h(SettingsPage));
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const style = document.createElement('style');
          style.setAttribute('data-plugin', 'dsh-character-hub');
          style.textContent = CSS;
          document.head.appendChild(style);
          return () => style.remove();
        }, 'character-hub: styles');
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'character-hub', order: 46, label: '角色簿',
        }, SettingsPage));
        // 左侧栏入口：sidebar.panellist 是列表，点开显示 main 里同 key 的页面。
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: 'character-hub', order: 21, label: '角色簿' },
          SidebarIcon,
        ));
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'character-hub' }, MainPage));
      },
    };
  },
});
