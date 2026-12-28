# 角色簿 · Character Hub

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）用的可视化角色簿：维护角色人设、记忆目录、记忆方式和能力模板，然后把每个角色写成 **DSH 原生预设**。角色保存后由 DSH 自己加载；角色簿插件只是设置器，之后即使被禁用或卸载，已经保存的角色预设仍然存在。

兼容 DSH `0.4.0-rc.1`（`engines.dsh: ^0.4.0-rc.1`）。不需要安装脚本、编译步骤或额外依赖。

## 安装

在 DeepSeek Harness 的插件管理里安装 npm 包：

```text
dsh-character-hub
```

或者让 Agent 用插件管理工具安装 `dsh-character-hub`。启用后，在 **设置 → 角色簿**，或左侧栏的 **角色簿** 里打开。

### 首次使用：安装生成的原生预设 bundle

0.3.0 起，角色预设不在运行时注册。保存角色时，角色簿会生成一份独立的原生预设 bundle，包含：

- `cordis.patch.yml`（标准块状 YAML）
- `package.json`
- `tool-policy.mjs`

默认位置是数据目录下的 `presets-bundle`（默认即 `$DSH_HOME/character-hub/presets-bundle`；未设置 `DSH_HOME` 时是 `~/.dsh/character-hub/presets-bundle`）。也可以在配置里用 `presetBundleDir` 指定其他绝对路径。

**首次使用需要把生成的这个目录安装进 DSH profile 一次**：在插件管理选择「添加插件 → 本地目录」，安装 `presetBundleDir` 指向的目录（包名是 `@local/dsh-character-presets`），并启用它。之后每次在角色簿保存，都会自动重写并重载这份 bundle。

- 保存角色后，新开会话（或重启 DSH 后打开旧会话）才能用上新人设 / 新模式；已经开着的会话保留旧修订。
- 从 0.2.x 升级：先升级插件，再在角色簿里重新保存角色以生成原生 bundle，然后按上面安装一次。0.2.x 的旧会话仍保留旧记录。
- 生成的 `cordis.patch.yml` 和 `tool-policy.mjs` 每次保存都会重写，**不要手工修改生成文件**。

## 能做什么

- **角色编辑**：名字、一句说明、ID、完整人设、记忆方式、记忆目录、预设模式、能力勾选、排序、启用/停用。
- **预设模式（每个角色一次只能选一种，互不叠加）**：
  - **纯角色（`pure`，默认）**：给角色扮演用。人设 + 文件读写 + 文件搜索 + 轻量时间上下文 + 隔离子组里的工具结果裁剪；默认允许星汐查询工具（`xingxi` / `xingxi_read`）；不挂技能、网页、子代理、待办/目标、全局 `AGENTS.md` 等。`config.enablePwsh: true` 时（默认关闭）还会在 Windows 上加 `pwsh` 工具。
  - **自定义（`custom`，高级）**：按组勾选 `fileTools`、`fsSearch`、`pwsh`、`time`、`agentInstructions`、`skills`、`web`、`subagents`、`extras`（问答/待办/目标）、`xingxi`。未勾选的宿主插件工具会尽量在这个角色的预设里收窄，不影响别的角色和全局插件。
  - **DSH 内置模式快照**：`standard`（标准模式）、`chat`（聊天模式）、`ptc`（PTC 模式）、`minimal`（极简模式）、`cordis`（创造模式）。选中后复制 DSH 当前该内置预设的完整工具和上下文，只把系统人设换成这个角色；不覆盖 DSH 自带预设，也不影响其他角色。它们是生成时的**快照**：DSH 升级或修改内置预设后，在角色簿重新保存即可更新，不会自动跟随。
- **两种记忆方式**：`self`（自己记，默认）或 `xingxi`（搭配星汐）。
- **从记忆文件夹导入**：读取已有目录里的 `master-profile.md`、`*档案*.md` 或 `人设.md` 生成草稿；原文件只读，保存前只是草稿。
- **思考规则**：人设缺中文思考规则时自动补上「思考也用中文组织；必要的路径、代码、工具名保留原文。」已有等价表述不重复加。
- **Agent 工具**：`character_hub_list`、`character_hub_get`、`character_hub_save`、`character_hub_delete`，和界面共用同一份数据。
- **作者支持按钮**：标题旁有一个「支持作者」小按钮，点击在新窗口打开[爱发电页面](https://ifdian.net/a/DeepDeep)。它只是外链，不影响插件功能。

## 两种记忆方式（每个角色单独选）

| | 自己记 `self`（默认） | 搭配星汐 `xingxi`（可选） |
|---|---|---|
| 适合 | 想开箱即用、让角色自己管 Markdown 记忆 | 已装星汐，愿意整理档案并按会话绑定 |
| 人设里自动补什么 | 补读/写记忆卡和日记的说明 | 不补任何“自己读写记忆/日记”的说明，只保留思考规则和手写人设 |
| 保存时对记忆文件做什么 | 在 `memoryDir` 创建缺失目录、`日记/` 和空白 `记忆卡.md`；已有文件不覆盖 | 只记录路径，不创建、不改写、不删除任何文件 |
| 记忆由谁整理 | 角色按提示用文件工具读写 | 星汐整理档案；角色用 `xingxi` / `xingxi_read` 查 |

没有 `memoryMode` 字段的旧角色按 `self` 处理；只有明确选择，或把配置 `defaultMemoryMode` 改成 `xingxi`，才进入「搭配星汐」。

- **`self`**：保存时只新建不覆盖地准备缺失的 `memoryDir`、`日记/` 和空白 `记忆卡.md`；准备失败只警告，不丢角色。读取和写入靠模型在对话里自己执行，可能漏记或记乱；读整本文件也会占上下文。
- **`xingxi`**：角色簿只保存路径，不碰该目录里的任何记忆文件。星汐不是内置依赖：需要自己安装并启用 `dsh-xingxi`；新开会话后到 **星汐 → 星坊 → 当前会话** 绑定到同一个记忆目录，绑定按会话保存，每个新会话都要重新绑。星汐主要是整理档案和查询型工具，不是每轮自动注入上下文。
- **切换**：改「记忆方式」→ 保存 → 新开会话才生效。切到 `xingxi` 会移除角色簿自动补的旧记忆说明，保留手写人设和思考规则，不删记忆文件；切回 `self` 会补回说明和缺失脚手架。如果同一个目录还开着星汐的自动整理，请只留一种整理者。

角色预设使用 `complete: true`，只保留角色人设作为系统提示，并关闭可选运行时上下文；它**不会**屏蔽以普通消息注入的全局 `AGENTS.md`，也不会取消已挂载工具的定义和使用说明。选 `xingxi` 只代表角色簿不补自己读写记忆的提示，管不到全局 `AGENTS.md` 或其他插件。

## 给 AI 的说明

- 字段含义、预设模式、排序、按钮行为等维护细节在 [维护手册](docs/character-hub-maintenance.md)；**只有用户让 AI 修改或解释角色簿设置时才需要去读**，平时不要把这些说明塞进上下文。
- `character_hub_get` 返回 `presetMode`（`pure` / `custom` / `standard` / `chat` / `ptc` / `minimal` / `cordis`）、`capabilities`、`memoryMode`、`memoryDir` 等字段；`character_hub_list` 每行也会标出模式和启用状态。
- 切模式：`character_hub_save({ id, presetMode: 'custom', capabilities: { pwsh: false, web: true } })` 或只传要改的字段。保存会重写原生 bundle 并请求 DSH 重载；**不要手工改生成的 `cordis.patch.yml` / `tool-policy.mjs`**。
- `xingxi` 只表示角色簿不注入自写记忆提示、不自动写文件；**不代表星汐已安装、已绑定或会自动记住**。只有工具列表里确实有 `xingxi` / `xingxi_read` 才调用它们。星汐报未绑定时，让用户去星汐「星坊 → 当前会话」绑定到该角色的 `memoryDir`。
- 切换 `xingxi` 只会清理角色簿自动补的旧记忆说明；用户手写的类似“自己记日记”指令无法和自动段区分时不会擅自删除，保存后请用户自己检查。
- 角色簿插件加载失败或被禁用时，已经保存的原生预设仍在；不要尝试在运行时重新注册预设。

## 数据放在哪里

默认数据文件：

```text
$DSH_HOME/character-hub/characters.json
```

未设置 `DSH_HOME` 时是当前用户的 `~/.dsh/character-hub/characters.json`（Windows 为 `%USERPROFILE%\.dsh\character-hub\characters.json`）。

- 同目录的 `sync-status.json` 记录最近一次原生 bundle 生成状态（`mode: native-bundle`）。
- 默认生成的原生 bundle 在同一数据目录下的 `presets-bundle/`；可用配置 `presetBundleDir` 改到任意绝对路径。
- 角色默认 `memoryDir` 是数据目录下的 `memory/<id>`；也可以填任意绝对路径。只有 `self` 模式保存时才会创建缺失的目录和记忆脚手架。
- 想改数据文件位置，在 `cordis.patch.yml` 的 `character-hub` 行配置 `config.dataFile`。
- 高级配置：`defaultMemoryMode`（`self` 默认或 `xingxi`）、`enablePwsh`（Windows 上给纯角色/自定义加 `pwsh`，默认关闭）、`presetBundleDir`。
- 数据全部保存在本机；插件只调用本机同源 HTTP 接口，不上传角色或记忆，也没有遥测。只有点击「支持作者」或「反馈与建议」时浏览器才会打开外部链接。

## 反馈与建议

遇到问题或想提功能建议，欢迎在 [GitHub Issues](https://github.com/DeepSeek-fish/dsh-character-hub/issues/new/choose) 提交；角色簿设置页底部也有「反馈与建议」入口。

- 问题反馈：写清楚插件版本、DSH 版本、系统版本、操作步骤、预期结果和实际结果；有报错就附上报错文字或截图。
- 功能建议：说说使用场景、现在哪里不方便、希望怎么改。
- Issues 是公开可见的：**请勿贴出角色人设全文、记忆内容、星汐绑定信息、账号或密钥**；截图前先打码。
- 没有 GitHub 账号：可以到 [爱发电](https://ifdian.net/a/DeepDeep) 留言或私信作者。

## 开发与测试

仓库包含无构建步骤的 Host（`index.js` + `native-presets.js`）和 Client（`client.js`），以及 Node 内置测试：

```bash
node --check index.js
node --check native-presets.js
node --check client.js
node --test tests/core.test.mjs
```

当前 18 条测试覆盖记忆方式、原生 bundle 生成、纯角色默认、自定义能力、内置模式快照克隆、块状 YAML 输出、bundle 写入失败等，均使用临时目录，不碰真实角色数据。测试会从 DSH profile / 安装目录解析 `yaml` 库；没有 DSH 环境时需能解析到 `yaml` 包。

## 许可证

[MIT](./LICENSE) © 2026 lead
