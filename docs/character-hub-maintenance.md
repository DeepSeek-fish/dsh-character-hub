# 角色簿维护手册（dsh-character-hub）

> 版本：0.3.0，适配 DSH `0.4.0-rc.1` 及以上 `0.4.x`。
> 这份手册只在**用户要求 AI 修改或解释角色簿设置**时按需查阅；平时不需要读，也不要把它塞进系统提示或工具说明。

## 结构

- 角色数据在 `characters.json`（默认 `$DSH_HOME/character-hub/characters.json`，未设置 `DSH_HOME` 时为 `~/.dsh/character-hub/characters.json`）。
- 保存角色时，角色簿生成一份独立的原生预设 bundle：`cordis.patch.yml`、`package.json`、`tool-policy.mjs`，默认放在数据目录的 `presets-bundle/`，可用 `presetBundleDir` 改名/改位置。
- 这份 bundle 需要**安装进 DSH profile 一次**（`@local/dsh-character-presets`，本地目录安装）；之后角色簿保存会重写它并请求 DSH 重载。生成的 `cordis.patch.yml` 每次保存都会重写，**不要手工修改**。
- 角色预设由 DSH 自己通过 `@deepseek-ai/dsh-agent-preset` 加载；角色簿插件只是设置器。禁用/卸载角色簿后，已保存的原生预设仍然可用，旧会话可以恢复。
- 改任何会进预设的字段（人设、模式、能力、排序等）后，**新开会话**或重启 DSH 后打开旧会话才用新设定；正在开着的会话保留旧修订。

## 字段与界面说明

| 字段 / 项目 | 作用与注意点 |
|---|---|
| `id` | 角色内部唯一 ID（小写字母、数字、连字符）。预设注册为 `preset-<id>`，会话的 `agentPreset` 也记录这个值。创建后不能改；新角色保存后固定。内置预设 ID（`standard`/`chat`/`ptc`/`minimal`/`cordis` 等）保留，不能用。 |
| `name` | 显示名，出现在角色簿左侧和 DSH 新建会话的预设列表。 |
| `description` | 预设列表里的一句说明；可留空。 |
| `persona` | 角色的完整人设 / 系统提示词。`pure`/`custom` 用它当完整系统人设；五个内置模式把它替换进内置预设的 `persona.prefix`，保留内置预设原有的 `complete` 等设置。生成时还会按当前 `memoryMode` 补思考规则或自己记记忆的说明，但不碰记忆文件里的内容。 |
| `memoryMode` | `self`（自己记，默认）：补自己读记忆卡、写日记的提示；保存时创建缺失的 `memoryDir`、`日记/` 和空白 `记忆卡.md`，已有文件不覆盖。`xingxi`（搭配星汐）：只记路径，不补自写记忆提示，不创建/改写/删除记忆文件；需要用户另装星汐并在星汐 → 星坊按会话绑定同一个目录，不会自动每轮注入。 |
| `memoryDir` | 角色记忆目录的绝对路径；留空时默认是数据目录下的 `memory/<id>`。`self` 模式保存时准备目录；`xingxi` 只保存路径，不创建。 |
| `presetMode` | 一个角色一次只能选一种模式，互不叠加，所以不会和 DSH 自带模式冲突。`pure` 纯角色（默认）：人设 + 文件读写 + 文件搜索 + 轻量时间上下文 + 隔离的工具结果裁剪，允许 `xingxi`/`xingxi_read`；`config.enablePwsh: true` 时在 Windows 上额外挂 `pwsh`（公开默认关闭）；不挂技能、网页、子代理、待办、全局 AGENTS.md，其余宿主工具由 `tool-policy.mjs` 收窄。`custom` 自定义：按 `capabilities` 逐项勾选。`standard` 标准 / `chat` 聊天 / `ptc` PTC / `minimal` 极简 / `cordis` 创造模式：复制 DSH 当前对应内置预设的全部工具和上下文，只把系统人设换成本角色；是生成时快照，DSH 升级或内置预设改动后要在角色簿重新保存生成，不覆盖 DSH 自带预设。 |
| `capabilities` | 仅在 `custom` 下显示勾选，布尔键：`fileTools`（read/write/edit）、`fsSearch`（glob/grep）、`pwsh`（终端）、`time`（轻量时间上下文）、`agentInstructions`（全局 AGENTS.md）、`skills`（技能目录与 skill 工具）、`web`（网页搜索/抓取）、`subagents`（子代理）、`extras`（问答/待办/目标工具）、`xingxi`（允许星汐工具）。`pure` 使用默认勾选，不读取自定义组合。 |
| `order`（界面「排序」） | 纯显示顺序，**数字越小越靠前**；新角色默认 50。DSH 自带预设占 1–5（标准 1、聊天 2、PTC 3、极简 4、创造 5），所以角色用 6 或更大即可排在自带预设后面（例如 21–24 也可以）；同号按 ID 字母序。DSH 注册表和角色簿左侧列表都按 `order` 升序；这个值写进生成 bundle 的 `config.order`。**只影响列表顺序**，不影响人设、记忆、工具或已开会话。界面只有「排序」标签，不塞额外说明。 |
| `enabled`（界面「在预设列表里启用」） | 取消勾选并保存后，该角色从原生预设 bundle 移出（不删角色记录、记忆文件和人设原文），角色簿里仍保留记录；重新勾选保存会加回预设。 |
| 名字 / ID 能否改 | 已有角色的 ID 输入框禁用，只能改名字、说明、人设等；新建时才填 ID。ID 冲突会报错，不覆盖已有角色。 |
| 保存并应用 | 写入 `characters.json`，重新生成整份原生预设 bundle，有变化就请求 DSH 重载 bundle。**新会话**或重启后打开旧会话才用新设定；保存不删除任何记忆文件。 |
| 从角色簿移除 | 从角色记录和原生预设 bundle 里移除该角色；不删除记忆目录、记忆文件和人设原文。 |
| 从记忆文件夹导入 | 只读所选文件夹里的 `master-profile.md` / `*档案*.md` / `人设.md` 生成草稿，不改原文件；确认后仍需「保存并应用」。 |
| 页面顶部的角色列表 | 按 `order` 升序；每项显示「id · 预设模式 · 记忆方式」，停用的标「停用」；预设错误会显示错误行。 |

## 给 AI 的操作建议

- 用户要求“改角色/改人设/切模式/改排序”时，先读对应角色记录，只改用户点名的字段；保存前按用户环境做好必要备份，**不要动记忆目录里的文件，除非用户明确要求**。
- 优先用 `character_hub_get` / `character_hub_save`；不要手工编辑生成的 `cordis.patch.yml` 或 `tool-policy.mjs`，它们下次保存会被覆盖。
- 切换 X 后告诉用户：保存只写配置和原生 bundle，不删记忆；正在开的旧会话保留旧设定，新会话或重启后打开旧会话才生效。
- 不要因为角色预设没立即在旧会话生效就重启/重写会话，也不要把插件里的详细字段表复制进系统提示。

## 给维护者的技术备注

- `pure` 的 `tool-result-pruner` 必须放在 `cordis:group` 且 `isolate: { toolResultPruner: true }` 内，否则 DSH 报 `Preset services require isolate realms: toolResultPruner`，所有角色预设 broken。
- `cordis.patch.yml` **必须输出块状 YAML**（`- insert:` 行），由 `native-presets.js` 的 `renderYaml()` 生成；不能退回 JSON 数组写法。JSON 对 DSH 合法，但插件市场 `dshmarket` 的逐行校验认不出条目，会误报“声明入口产物缺失”。测试会检查块状结构，并验证换行、引号、反斜杠、`#`、冒号等文本往返无损。
- 五个内置模式在生成时读取 DSH 当前的预设声明并深度复制，`!!js` 条件在生成时解析（平台、`profileContext`、`skillsDir` 绝对路径）；修改这些逻辑后需在实际 DSH 会话里验证一次新建的临时角色，测完删除。
- 测试：`node --check index.js native-presets.js client.js` 和 `node --test tests/core.test.mjs`（18 条），全部使用临时目录，不碰真实角色数据。测试从 DSH profile / 安装目录解析 `yaml` 库；没有 DSH 环境时需安装 `yaml` 包。
