# Workspace Diff

[English](README.md) | 简体中文

一个 [Orca](https://github.com/orca-app/orca) 插件：在右侧边栏里，把**当前工作区所有 git 仓库**的未提交改动合成一份 GitHub 风格的 diff —— 双列（左右对照）或单列，并在 agent 改文件时实时更新。

![双列视图，浅色主题，文件头带历史 / 退回 / 复制 / 打开四个操作](docs/screenshots/split-light.png)

![双列视图，深色主题](docs/screenshots/split-dark.png)

## 为什么做它

一个 Orca 工作区常常同时是多个仓库（多个服务、一个 app、一份 vendor 进来的库），而一次 agent 会话可能横跨它们。Orca 自带的 review 面板一次只看一个仓库。这个面板会把整个工作区走一遍，按仓库分组，用大家已经熟悉的 GitHub 阅读方式展示 —— 再加上 GitLens 那些让长 diff 真正能读下去的能力（blame、历史、stash、展开上下文）。

## 功能

**diff 视图**

- **双列或单列。** 左右对照（前 / 后）配一个 `⇄` 互换按钮，或每处改动一行。侧边栏够宽时默认双列；长行换行而不是横向滚动。
- **词级高亮**：配对的行内标出真正改动的词（GitHub 那种深色标记），可开关；在 worker 里算好，切换视图不重新拉数据。
- **可展开的上下文。** 每个 hunk 之间的空档都有一条展开带：点一次多 40 行（共 16 级），Shift 点击直接展开到底；文件尾部也有一条，能一直展开到文件末尾。
- **忽略空白。** 按文件重跑 `git diff -w`。
- **语法高亮**：约 30 种语言，走 Shiki（VS Code 用的那套引擎）；token 同时带浅色与深色两套颜色，切主题只换 CSS 变量。
- **跟随编辑器排版。** 代码字体、字号、连字跟随 Orca 编辑器（`editor.readTypography`），改了即刻生效。
- **分片渲染。** 4 千行的 diff 先画前 ~900 行，滚动到哪里补到哪里，没人看的行永远不建；搜索和 hunk 跳转会先把整张表补完。
- **实时更新。** 每个仓库都挂了 `fs.watch`（400ms 去抖）；会话写文件或提交后，打开的面板一秒内更新，且不丢滚动位置。
- **改动间跳转。** `↑`/`↓` 走遍所有已加载文件的每个 hunk，落到折叠文件会先展开它、闪一下该行，并显示走到第几处（`3/12`），到头循环 —— 和 VS Code 的 F7 一致。

**导航与 review**

- **多仓库。** 按仓库出筛选 chip，用工作区内的相对路径命名（`services/api` 与 `apps/api` 不会混），每个文件带 `A`/`M`/`D`/`R` 标记、`+N −N` 与五格 diffstat。
- **文件夹树**，带按状态筛选；也可以切成平铺列表。状态 chip 只改屏幕上的东西，不改已经取回的东西：切回来时文件都还在内存里。
- **Viewed 标记**（GitHub 那个勾选框）：勾上自动折叠该文件，刷新后保留，文件再次变化时自动取消。
- **文件头的四个操作**：打开该文件的提交历史、退回 `HEAD` 版本、复制路径、在 Orca 编辑器里打开。旁边就是 Viewed 勾选框，勾上即折叠。
- **内容搜索**：命中计数 + 上一个/下一个跳转，双列与单列都支持。
- **逐行 blame 悬停**：提示框锚定在你指的那一侧下方，commit hash 是链接，点了直接进该文件的历史。
- **文件历史**：这个文件被哪些提交改过，每条都能当 diff 打开。
- **stash 列表**（GitLens 风格），每个 stash 里的文件都能单独看 diff。

**把改动撤回去**

- **撤销选中的行**。在改动块上选行，点**撤销**：每个文件只写一次，只有选中的那些行动——新增行消失，删除行回到原位（替换行两件事一起做）。提交和 stash 是「看历史」，不是未完成的工作，所以那些行不给撤销。
- **怎么写都不会把文件弄坏**。worker 先重读文件，逐行核对面板当时显示的内容（agent 期间改过就返回 `stale` 拒绝，而不是写坏），保留 diff 里根本看不到的 CRLF 和文件末尾换行，一次写入，并把原字节备份到 `.git/orca-workspace-diff/`。全程不进暂存区。
- **整份文件退回**。任何已跟踪文件的标题栏都有退回按钮：点两下，文件回到 `HEAD` 的内容（`git restore --worktree`，不动索引）。
- **逐步后悔**：两种写操作之后，选区条会给出 30 秒的「撤销这次写入」，把之前的字节原样写回。跨多个文件的选区会写多个文件，撤销时一次退回一个。
- 冲突中、二进制、已删除、过大的文件都会带原因拒绝；仓库处在 merge / rebase / cherry-pick / revert 中间也拒绝。

**把代码交给 agent**

- 选行（⌘/Ctrl 点击或拖框扫选），然后 **添加到对话**、**复制**，或**拖拽手柄**丢进输入框：选区会变成一段 ` ```diff ` 代码块，写明文件路径（若来自历史视图，还会写明 commit）。
- 有终端的 agent 会把内容打进它的终端（不会回车提交）；没有终端的聊天、以及剪贴板被禁的 frame，走 worker 写到系统剪贴板并明确提示。

**其他**

- 浅色 / 深色主题跟随 Orca；面板里所有文案跟随 Orca 的界面语言（中文 / 英文）。worker 的错误以 code 传回，因此也能本地化。
- 没有运行时 npm 依赖：Shiki 与 jsdiff 都是 vendored 的（见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)）。

## 环境要求

- Orca `>= 1.4.248`（带 plugin API 1 的版本）。
- 机器上有 `git`，且工作区在本地磁盘（远程工作区会被识别并提示，但不可浏览）。

## 安装

从 GitHub 安装 —— Orca 会先打印一个 approval fingerprint，列出它将被授予的权限；加 `--approve` 再跑一次表示接受：

```bash
orca plugin install lei0320/orca_workspace_diff --ref v0.24.15
orca plugin install lei0320/orca_workspace_diff --approve <fingerprint>
```

从本地 clone 装成开发插件（改代码即热重载）：

```bash
git clone https://github.com/lei0320/orca_workspace_diff.git
cd orca_workspace_diff
orca plugin dev load .
```

然后在 Orca 右侧边栏打开 **工作区改动**（侧边栏标签取自 manifest，是固定字符串；面板正文跟随你的 Orca 语言）。

## 权限

插件以 `trusted-worker` 运行：在 Orca 宿主机上跑自己的 Node.js 进程，拥有你这个账号本来就有 git 与文件系统权限。它声明：

| 能力 | 用途 |
| --- | --- |
| `workspace:read` | 找到当前工作区、遍历里面的仓库、监听文件变化 |
| `agent:read` | 知道当前聚焦的聊天，以及它有没有可以打字的终端 |
| `terminal:send` | 把选中的代码块打进 agent 终端（从不回车提交） |
| `workspace:write` | 在 Orca 编辑器里打开文件、解析工作区路径 |

所有 git 调用都是只读的（`diff`、`show`、`log`、`blame`、`stash show`、`status`、`ls-files`）。只有两个按钮会写文件 ——「撤销这些行」和「退回 HEAD 版本」—— 每次只写一个文件，要二次确认，并可在同一处撤销。

## 实现

```
src/worker.ts     trusted-worker：跑 git、遍历工作区、监听文件、
                  解析 diff、逐行高亮、应答面板请求
src/diff.ts       纯 unified-diff → 双列行的解析器（无 I/O、无 DOM）
src/highlight.ts  Shiki 初始化：一个 highlighter、两套主题、逐行 token
src/panel.html    UI 的标记与样式
src/panel/        页面脚本，ES 模块、无构建：main.js（DOM 与事件）以及它旁边的模块——
                  keys.ts（行键、错误文案）、gaps.ts（展开带、hunk 头）、stats.ts（diffstat、
                  汇总行）、fold.ts（哪些文件是折起的）、answers.ts（批量取数队列）、
                  sections.ts、list.ts、search.ts、stash.ts。纯值的几个都有单测
src/vendor/       shiki.js、jsdiff.cjs 及其类型声明
```

- 单条应答不能超过 1 MiB，因此面板只在你展开某个文件时才加载它的 diff（`diff.file`），每条应答都有上界；超大文件会带一条截断说明。
- 双列的行结构由 `src/diff.ts` 产出：一个改动块里删除行与新增行按下标配对，上下文行复制到两侧，只有配对成功的行才会算词级标记。
- 面板按「文件 + 选项（空白）」缓存行，折叠、搜索、切布局都不会重新问 git。

## 开发

```bash
npm install
orca plugin types .     # 生成 .orca/types，tsconfig.json 继承它
npm run typecheck       # tsc --noEmit
npm run test            # orca plugin test . — 跑 diff、panel、worker、writes 四个测试文件
orca plugin dev load .  # 装进 Orca 作为开发插件
orca plugin dev reload . --approve   # 改完代码热重载
orca plugin shot . --panel workspace-diff --theme dark --out /tmp/shot.png
```

`orca plugin test` 不沙箱、受信任 —— 它跑本插件自己的测试，其中包含端到端的一轮：对临时创建的真仓库调用真 `git`（多仓库工作区、未跟踪文件、无提交的 HEAD、重命名、非 ASCII 路径、stash、空白选项、blame、历史、选区）。**没有 CI**：这些测试需要机器上装有 Orca CLI。

几个省时间的经验：

- 插件目录里存在 `node_modules/` 时 `orca plugin validate .` 会失败（`node_modules/.bin` 里的符号链接触发了「插件内容不允许符号链接」检查）。干净 clone 能通过 —— 而 Orca 安装的就是干净 clone。
- `diff.blame`、`diff.stashes` 等由面板调用；调试时 `orca plugin dev request . diff.load` 可以直接打印一份真快照。

## 已知限制

- 面板展示的是未提交的改动（工作区 + 暂存区 vs `HEAD`，外加未跟踪文件），不是分支区间 diff。
- 远程工作区只识别并提示，不浏览。
- 二进制文件、仅权限变化的改动只做说明，不显示 diff；merge commit 没有唯一的双列对照，会给出提示。
- 只写「撤回」这一类操作：撤销选中的行、整份文件退回 `HEAD`、以及一步后悔。不做暂存、不做提交、不做编辑。

## 许可证

MIT —— 见 [LICENSE](LICENSE)。随包分发的第三方代码与素材见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
