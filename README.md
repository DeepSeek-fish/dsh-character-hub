# 角色簿 · Character Hub

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）提供的一份可视化角色簿：在设置页里维护角色人设和记忆目录路径，保存后立即注册成可选的 Agent 预设，同时给 Agent 一组读写同一份角色簿的工具。

兼容 DSH `0.3.0-rc.5`（`engines.dsh: ^0.3.0-rc.5`）。

## 安装

在 DeepSeek Harness 的插件管理里安装 npm 包：

```text
dsh-character-hub
```

或者让 Agent 用插件管理工具安装 `dsh-character-hub`。安装后启用，在 **设置 → 角色簿**，或左侧栏的 **角色簿** 里打开。

不需要安装脚本、编译步骤或额外依赖。

## 能做什么

- **角色编辑**：名字、一句说明、ID、完整人设、记忆目录、排序、启用/停用，全部在界面上改。
- **自动注册预设**：保存后立刻注册（或更新）一个 Agent 预设，新开会话时在预设列表里选择。
- **Agent 工具**：`character_hub_list`、`character_hub_get`、`character_hub_save`、`character_hub_delete`，和界面共用同一份数据。
- **从记忆文件夹导入**：读取已有目录里的 `master-profile.md`、`*档案*.md` 或 `人设.md`，生成人设草稿并补上思考规则；原文件只读，保存前只是草稿。
- **不管理记忆文件**：保存角色时只记录记忆目录路径，不会创建或改写记忆目录、`记忆卡.md`、`日记/` 等任何记忆文件。记忆的读写交给用户自己的记忆插件（例如星汐）或手动管理。
- **思考规则**：新导入或保存的人设如果还没有中文思考规则，会自动补上「思考也用中文组织；必要的路径、代码、工具名保留原文。」已有等价表述不重复加。
- **作者支持按钮**：标题旁有一个「支持作者」小按钮，点击在新窗口打开作者的[爱发电页面](https://ifdian.net/a/DeepDeep)。它只是外链，不影响插件功能。

## 数据放在哪里

默认数据文件：

```text
$DSH_HOME/character-hub/characters.json
```

未设置 `DSH_HOME` 时是当前用户的 `~/.dsh/character-hub/characters.json`（Windows 为 `%USERPROFILE%\.dsh\character-hub\characters.json`）。

- 同目录的 `sync-status.json` 记录最近一次同步状态。
- 新角色的默认记忆目录路径是数据目录下的 `memory/<id>`；也可以填任意绝对路径。这里只记录路径，不会创建目录。
- 想改数据文件位置，在 `cordis.patch.yml` 的 `character-hub` 行配置 `config.dataFile`。
- 数据全部保存在本机；插件只调用本机同源 HTTP 接口，不上传角色或记忆，也没有遥测。只有点击「支持作者」时浏览器才会打开外部链接。

## 角色和预设

- `id`：内部 ID，同时用作 Agent 预设 ID。只支持小写英文、数字和连字符，创建后不可修改。
- `persona`：完整的系统提示词（预设使用 `complete: true`）。**注意：即使开启 `complete`，DSH 仍会注入全局 `AGENTS.md`；`complete` 并不意味着全局规则不会生效。** 如果不想让角色被全局角色设定影响，应让 `AGENTS.md` 保持通用，或为不同角色建立独立 profile。
- 保存后注册的预设会挂上 `@deepseek-ai/dsh-persona`、`@deepseek-ai/dsh-tool-fs`、`@deepseek-ai/dsh-tool-fs-search`；在 Windows 上还会挂上 `@deepseek-ai/dsh-tool-pwsh`（`pwsh` 工具），工具说明由 DSH 自动提供。
- 已经打开的会话不会热更新人设；请新开会话或重新选择该预设。
- 「从角色簿移除」只删角色簿记录并注销预设，不会删除记忆文件或原始人设文件。
- 记忆目录由你完全掌控；角色簿只记录路径，不创建、不改写、不删除其中的记忆文件。

## 开发与测试

仓库包含无构建步骤的 Host（`index.js`）和 Client（`client.js`），以及 Node 内置测试：

```bash
node --check index.js
node --check client.js
node --test tests/core.test.mjs
```

测试使用临时目录和 mock 上下文，不碰真实角色数据。

## 许可证

[MIT](./LICENSE) © 2026 lead
