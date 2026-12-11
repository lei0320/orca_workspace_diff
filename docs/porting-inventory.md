# 移植清单：三套参考插件的全部功能，逐项判定

本文件是 workspace-diff 的参考功能台账。每一行都对应参考插件里真实存在的一组命令，判定只有五种，**没有「暂时不看」这种模糊状态**。

- ✅ 已移植　👁 值得抄·只读　✍️ 值得抄·写盘　➖ 不适用（长在编辑器或云端）　⛔ 不抄（Orca 原生已有 / 场景不符 / 商业功能）
- 写盘类里行级撤销与整文件退回已在 0.20.0 落地，下面的 ✍️ 判定保留为当时的评估记录。

## 来源与方法

| 参考对象 | 版本 | 枚举方式 | 命令数 |
|---|---|---|---|
| GitLens（gitkraken/vscode-gitlens） | 19.7.0 | `package.json` 的 `contributes.commands`，标题经 `package.nls.json` 还原 | **1203** |
| VS Code 内建 git（microsoft/vscode `extensions/git`） | main | 同上 | **183** |
| Git Graph（mhutchie/vscode-git-graph） | 最新 README | README 的 Features 章节 + 命令表 | 15 类能力（9 条命令） |

GitLens 的 1203 条命令里，489 条属于 `views` 前缀——同一批动作在侧栏、图谱、检查视图、右键菜单各注册一次。按「动作」去重后收敛成 68 个能力族、约 35 个真实能力。

## GitLens：68 个能力族

| 能力族 | 命令数 | 代表命令 | 判定 | 说明 |
|---|---|---|---|---|
| `views` | 489 | Add as Co-author | Add as Co-authors | Add Co-authors... | Add Remote... | Apply | ⛔ 不抄 | 489 条是同一批动作在侧栏/图谱/检查视图/右键菜单的重复注册，能力本身在下面各族 |
| `graph` | 139 | Add as Co-author | Apply Saved Layout | Cherry Pick Commit... | Cherry Pick Comm | ⛔ 不抄 | 提交图谱 DAG：成本大，本面板是审阅视图，不是仓库浏览器 |
| `open` | 76 | Open Associated Pull Request | Open Blame Prior to Change | Open Changes | Open  | 👁 值得抄·只读 | 只取 Open on Remote 一族：把某行变成 GitHub/GitLab 永久链接 |
| `show` | 65 | Show Account in Settings | Show Branches View | Show Inspect View | Inspect Comm | ✅ 已移植 | Show Commits 即现在的文件历史视图；其余是侧栏导航 |
| `copy` | 55 | Copy Current Branch Name | Copy Link to Branch | Copy Link to Commit | Copy Link | 👁 值得抄·只读 | Copy Link to Code / Copy Link to Comparison：有远程时才有意义 |
| `ai` | 53 | Auto-Rebase... | Undo Auto-Rebase | Auto-Rebase Stacked Pull Requests... | Conne | ⛔ 不抄 | GitLens 的 AI 与 agent 集成——Orca 本身就是 agent，重复 |
| `git` | 41 | Git Branch... | Git Create Branch... | Git Delete Branch... | Git Prune Branches | ⛔ 不抄 | 分支/合并/推送等完整 git 工作流，Orca 侧栏原生已有 |
| `agents` | 24 | Allow | Always Allow | Approve Plan | Archive Session | Copy Last Prompt | Copy  | ⛔ 不抄 | GitLens 的 MCP/权限代理，与 Orca 会话模型冲突 |
| `diff` | 24 | Open Directory Compare (difftool) with... | Open Directory Compare (difftool) |  | 👁 值得抄·只读 | Open Line Changes with Previous Revision 可抄；Directory Compare 太重 |
| `review` | 24 | Cancel | Delete Comment | Delete Thread | Delete | Dismiss Finding | Edit Commen | ⛔ 不抄 | PR 评论线程，需要 PR 上下文，面板没有 |
| `stash` | 19 | Apply / Pop Stash... | Stash Changes... | Drop Stash... | Drop Stashes... | Rena | ✅ 已移植 | stash 列表 + 逐文件看 diff 已实现 |
| `plus` | 17 | Account Status (Debugging) | Connect Integrations... | Manage Integrations... |  | ⛔ 不抄 | GitKraken 商业订阅 |
| `toggle` | 16 | Toggle Git CodeLens | Toggle File Blame | Toggle File Changes | Toggle File Heat | ✅ 已移植 | 布局/词级/忽略空白开关已实现；Zen Mode 对应折叠全部 |
| `visualize` | 13 | Open Visual File History | Open Visual Folder History | Visualize Repository His | 👁 值得抄·只读 | Visual File History：按时间看某文件的改动强度，只读，中等成本 |
| `rebase` | 11 | Abort Rebase | Start/Continue Rebase | Disable Interactive Rebase Editor | Disab | ⛔ 不抄 | 交互式 rebase，Orca SCM 领域 |
| `create` | 8 | Create Branch... | Create Patch... | Create Pull Request... | Create Pull Reques | ✍️ 值得抄·写盘 | Create Patch：导出 .patch（配合「导出」这一项） |
| `restore` | 6 | Restore Changes (Checkout) | Restore Previous Changes | ✍️ 值得抄·写盘 | Restore Changes / Restore Previous Changes：把整份文件退回某版本 |
| `set` | 6 | Set as Default | Mark Remote as Having No Web Interface | Set Up Remote Provider | ⛔ 不抄 | 默认远端等配置项 |
| `switch` | 6 | Switch Mode | Switch Branch... | Switch to Branch... | ⛔ 不抄 | 分支切换 |
| `add` | 5 | Add Co-authors... | Add to .gitignore | ⛔ 不抄 | .gitignore 追加 / 加 co-author |
| `star` | 5 | Add to Favorites | ⛔ 不抄 | 收藏 |
| `unstar` | 5 | Remove from Favorites | ⛔ 不抄 | 取消收藏 |
| `browse` | 4 | Browse Repository from Revision | Browse Repository from Revision in New Window  | ➖ 不适用 | 在浏览器里浏览仓库，属于远程服务 |
| `compose` | 4 | Compose Commits... | ⛔ 不抄 | 提交信息编排，Orca SCM 已有 |
| `discard` | 4 | Discard Changes... | ✍️ 值得抄·写盘 | Discard Changes：丢弃改动，与「行级撤销」同族 |
| `external` | 4 | Open Changes (difftool) | Open All Changes (difftool) | ⛔ 不抄 | 交给外部 difftool |
| `fetch` | 4 | Fetch | ⛔ 不抄 | 网络同步 |
| `kepler` | 4 | Install Kepler | Start Task in Kepler | Start Review in Kepler | ⛔ 不抄 | 商业产品 |
| `publish` | 4 | Publish Branch | Publish Repository | ⛔ 不抄 | 推分支 / 建远端仓库 |
| `share` | 4 | Share as Cloud Patch... | Share Feedback (GitHub) | ⛔ 不抄 | Cloud Patch 云端分享，商业 |
| `start` | 4 | Start PR Review | Start PR Review with Agent | Start Work | Start Work with Agen | ⛔ 不抄 | Start Work / PR Review，云端工作流 |
| `associate` | 3 | Associate Issue with Branch... | ⛔ 不抄 | issue 与分支关联 |
| `compare` | 3 | Compare HEAD with... | Compare References... | Compare Working Tree with... | 👁 值得抄·只读 | Compare Working Tree with…：ref 选择器，和「会话基线」天然配套 |
| `connect` | 3 | Connect Remote Integration | ⛔ 不抄 | 远程服务集成 |
| `disconnect` | 3 | Disconnect Remote Integration | ⛔ 不抄 | 同上 |
| `quick` | 3 | Quick Open File History | ✅ 已移植 | Quick Open File History 已实现 |
| `reveal` | 3 | Reveal Commit in Side Bar | Reveal in Explorer View | ⛔ 不抄 | 在侧栏/资源管理器里定位 |
| `annotations` | 2 | Next Change | Previous Change | ✅ 已移植 | Next / Previous Change 已实现（工具栏上/下箭头） |
| `apply` | 2 | Apply Copied Changes (Patch) | ✍️ 值得抄·写盘 | Apply Copied Changes：粘贴补丁，需与导出配对 |
| `change` | 2 | Change Upstream... | ⛔ 不抄 | 改 upstream |
| `focus` | 2 | Focus on Branch | Focus on Pull Request | ⛔ 不抄 | 图谱聚焦 |
| `prune` | 2 | Prune | ⛔ 不抄 | 清理远端分支 |
| `remove` | 2 | Remove Remote | Remove Remote... | ⛔ 不抄 | 删远端 |
| `reset` | 2 | Reset Stored Data... | Reset Views Layout | ⛔ 不抄 | 重置存储 / 视图布局 |
| `run` | 2 | Run Task on Worktree... | ⛔ 不抄 | 在 worktree 上跑 task |
| `stashes` | 2 | Apply / Pop a Stash... | ✅ 已移植 | stash 应用/弹出入口已并入 stash 列表 |
| `timeline` | 2 | Refresh | Split Visual History | 👁 值得抄·只读 | 视觉历史时间线的一个小切片 |
| `unset` | 2 | Unset as Default | ⛔ 不抄 | 取消默认远端 |
| `clear` | 1 | Clear File Annotations | ➖ 不适用 | 清除编辑器内注解 |
| `close` | 1 | Close Unchanged Files | 👁 值得抄·只读 | Close Unchanged Files：关掉没有改动的文件（面板里很小） |
| `computing` | 1 | Computing File Annotations... | ➖ 不适用 | 进度提示 |
| `disable` | 1 | Disable Debug (Trace) Logging | ➖ 不适用 | 调试开关 |
| `enable` | 1 | Enable Debug (Trace) Logging | ➖ 不适用 | 调试开关 |
| `get` | 1 | Get Started | ➖ 不适用 | 引导页 |
| `ghpr` | 1 | Checkout Pull Request in Worktree (GitLens)... | ⛔ 不抄 | PR worktree 检出 |
| `gk` | 1 | Switch Organization... | ⛔ 不抄 | 组织切换 |
| `help` | 1 | Help Center | ➖ 不适用 | 帮助中心 |
| `invite` | 1 | Invite to Live Share | ⛔ 不抄 | Live Share |
| `launchpad` | 1 | Toggle Launchpad Indicator | ⛔ 不抄 | Launchpad 指示器，云端 |
| `paste` | 1 | Paste Copied Changes (Patch) | ✍️ 值得抄·写盘 | 同 apply |
| `pull` | 1 | Pull | ⛔ 不抄 | 网络同步 |
| `push` | 1 | Push | ⛔ 不抄 | 网络同步 |
| `regenerate` | 1 | Regenerate | ➖ 不适用 | 重新生成 |
| `report` | 1 | Report Issue (GitHub) | ➖ 不适用 | 提 issue |
| `scope` | 1 | Scope to Worktree | ⛔ 不抄 | 图谱范围限定 |
| `settings` | 1 | Refresh | ➖ 不适用 | 刷新设置 |
| `welcome` | 1 | Simulate Welcome in Editor (Debugging) | ➖ 不适用 | 调试用欢迎页 |
| `whats` | 1 | What's New (Release Notes) | ➖ 不适用 | 发行说明 |

## VS Code 内建 git：46 个能力族

它才是 `Stage Selected Ranges` / `Revert Selected Ranges` 的来源。GitLens 那边只有「从历史 Restore」。

| 能力族 | 命令数 | 代表命令 | 判定 | 说明 |
|---|---|---|---|---|
| `repositories` | 26 | command | ⛔ 不抄 | 仓库发现/打开/关闭，Orca 侧栏负责 |
| `commit` | 22 | command | ⛔ 不抄 | 提交、修正、签名提交——Orca SCM 已有 |
| `stash` | 13 | command | ⛔ 不抄 | 创建/弹出 stash；本面板只读它们的 diff |
| `open` | 10 | command | git | ➖ 不适用 | 打开仓库与 worktree |
| `graph` | 8 | command | ⛔ 不抄 | 内建图谱视图 |
| `push` | 8 | command | ⛔ 不抄 | 推送 |
| `stage` | 8 | command | ✍️ 值得抄·写盘 | **stageSelectedRanges / stageBlock**：选中行暂存 |
| `delete` | 7 | command | ⛔ 不抄 | 删分支/标签/worktree |
| `timeline` | 6 | command | 👁 值得抄·只读 | Timeline 视图：文件的历史事件（与 Visual File History 同族） |
| `unstage` | 5 | command | ✍️ 值得抄·写盘 | 与暂存成对：unstageSelectedRanges |
| `clean` | 4 | command | ✍️ 值得抄·写盘 | 清理未跟踪文件，危险且少见 |
| `close` | 4 | command | 👁 值得抄·只读 | Close All Unmodified Editors：等同于「关掉无改动文件」 |
| `fetch` | 4 | command | ⛔ 不抄 | 网络同步 |
| `pull` | 4 | command | ⛔ 不抄 | 网络同步 |
| `reveal` | 4 | command | revealFileInOS | ➖ 不适用 | 在系统文件管理器里定位 |
| `view` | 4 | command | ✅ 已移植 | View Changes / Staged / Untracked 就是面板的状态筛选 |
| `api` | 3 | api | ➖ 不适用 | 扩展 API |
| `blame` | 2 | command | ➖ 不适用 | 编辑器内的 blame 装饰；本面板做的是悬停 |
| `branch` | 2 | command | ⛔ 不抄 | 建分支 |
| `checkout` | 2 | command | ⛔ 不抄 | 检出 |
| `cherry` | 2 | command | ⛔ 不抄 | cherry-pick |
| `clone` | 2 | command | ⛔ 不抄 | 克隆 |
| `copy` | 2 | command | 👁 值得抄·只读 | 复制提交号 / 提交信息 |
| `create` | 2 | command | ⛔ 不抄 | 建标签 / worktree |
| `diff` | 2 | command | ✍️ 值得抄·写盘 | stageBlock / stageSelection，同「部分暂存」 |
| `merge` | 2 | command | ⛔ 不抄 | 合并 |
| `rebase` | 2 | command | ⛔ 不抄 | 变基 |
| `rename` | 2 | command | ⛔ 不抄 | 重命名文件/分支 |
| `revert` | 2 | command | ✍️ 值得抄·写盘 | **revertSelectedRanges / revertChange**：撤销选中范围 / 撤销一处改动 |
| `run` | 2 | git | ➖ 不适用 | 跑 git 合并工具 |
| `sync` | 2 | command | ⛔ 不抄 | 同步 |
| `accept` | 1 | git | ⛔ 不抄 | 接受合并 |
| `add` | 1 | command | ⛔ 不抄 | 加远端 |
| `compare` | 1 | command | 👁 值得抄·只读 | compareWithWorkspace：拿某提交与工作区比，配合基线选择 |
| `continue` | 1 | command | ➖ 不适用 | 本地克隆继续 |
| `ignore` | 1 | command | ⛔ 不抄 | 忽略文件 |
| `init` | 1 | command | ⛔ 不抄 | 初始化仓库 |
| `manage` | 1 | command | ⛔ 不抄 | 管理不安全仓库 |
| `migrate` | 1 | command | ⛔ 不抄 | 迁移 worktree 改动 |
| `publish` | 1 | command | ⛔ 不抄 | 发布分支 |
| `refresh` | 1 | command | ⛔ 不抄 | 刷新 |
| `remove` | 1 | command | ⛔ 不抄 | 删远端 |
| `reopen` | 1 | command | ⛔ 不抄 | 重开仓库 |
| `restore` | 1 | command | ⛔ 不抄 | 恢复提交模板 |
| `show` | 1 | command | ➖ 不适用 | 显示输出面板 |
| `undo` | 1 | command | ⛔ 不抄 | 撤销上次提交 |

## Git Graph：15 类能力

| 能力 | 判定 | 说明 |
|---|---|---|
| Git Graph 视图：本地/远程分支、Tag、未提交改动、提交列表 | ⛔ 不抄 | 图谱本身是另一个产品形态；本面板只做「这次会话改了什么」 |
| 提交详情视图（点提交 → 文件列表 → 点文件看 diff） | ✅ 已移植 | 等价于 0.14 的文件历史 + 提交 diff |
| 任意两提交对比（Commit Comparison） | 👁 值得抄·只读 | 和 ref 选择器是同一件事，做一次就够 |
| 未提交改动 vs 任意提交 | 👁 值得抄·只读 | 就是「会话基线」的推广：base 可选 |
| 代码审查进度（跨会话记住哪些文件看过，90 天过期） | 👁 值得抄·只读 | 本面板有文件级已读，但只在 localStorage；值得升级为持久化 |
| 分支/标签/提交的右键 git 动作（checkout、merge、rebase、cherry-pick、reset…） | ⛔ 不抄 | Orca SCM 原生已有 |
| Stash 创建/应用/弹出/删除 | ⛔ 不抄 | 面板只读 stash 的 diff；写操作交给 Orca |
| 提交图顶点悬停：该提交包含在哪些分支/标签里 | ➖ 不适用 | 依附图谱 |
| 分支过滤（下拉 + glob） | ⛔ 不抄 | 依附图谱 |
| Find Widget：在提交列表里搜提交信息/作者/哈希 | ➖ 不适用 | 面板已有 diff 内容搜索与路径搜索 |
| 列宽拖拽、列显示隐藏 | ➖ 不适用 | 没有表格列 |
| 仓库设置面板（远端、issue 链接、PR 模板） | ⛔ 不抄 | 仓库级配置 |
| 键盘快捷键（⌘F 搜索、⌘H 回 HEAD、⌘R 刷新、⌘S 跳 stash、上下键切换提交） | 👁 值得抄·只读 | 正对应「键盘导航」这一项，键位可以直接借 |
| 提交信息里的 emoji / Markdown 渲染 | ➖ 不适用 | 只在历史视图里出现，价值低 |
| 无障碍：A/M/D/R/U 的字母标记而不只靠颜色 | ✅ 已移植 | 面板已有 A/M/D/R 状态徽标 |

## 汇总

| 判定 | GitLens | VS Code git | Git Graph |
|---|---|---|---|
| ✅ 已移植 | 6 | 1 | 2 |
| 👁 值得抄·只读 | 7 | 4 | 4 |
| ✍️ 值得抄·写盘 | 5 | 5 | 0 |
| ➖ 不适用 | 12 | 7 | 3 |
| ⛔ 不抄 | 38 | 29 | 5 |

> 已移植那一列：GitLens 记 6 个能力族，实际落到面板上是 18 项具体功能（见 README 的 Features）。两者口径不同——一族里可能有多个可抄的点，也可能只有一个。

## 结账：真正没做的

### 只读（不动用户文件）

1. **远程永久链接**：`Copy Link to Code` / `Open on Remote`，把选中行变成 GitHub/GitLab 的行级链接。
2. **ref 选择器**：`Compare Working Tree with…` / `compareWithWorkspace`，把「会话基线」推广成可选任意提交。
3. **撤销 / 暂存之外的可达性**：`Close Unchanged Files`、`Visual File History`（改动强度时间线）、`⌘H/⌘S/上下键` 那套键位。
4. **已读状态的持久化**：Git Graph 的 code review 跨会话记住、90 天过期；本面板的已读只在 localStorage。

### 写盘（会改用户文件或仓库）

5. ~~**行级撤销**~~（`revertSelectedRanges` / `revertChange` / `discardChanges`）：**0.20.0 已移植**——选行后两段式确认，worker 逐行核对后一次写盘，保留 CRLF，30 秒内可一步撤回。
6. **部分暂存**（`stageSelectedRanges` / `stageBlock` / `unstageSelectedRanges`）：需要 index 视图才看得见结果。
7. **导出 / 粘贴补丁**（`Create Patch`、`Apply Copied Changes`）：导出是只读，粘贴才是写。
8. ~~**整份文件退回某版本**~~（`Restore Changes`）：**0.20.0 已移植**——文件头退回按钮 + 两段式确认，走 `git restore --worktree`，不动索引。

写盘类现在剩 2 项：部分暂存（6）、粘贴补丁（7）。

## 一句话结论

三套插件加起来近 1400 条命令，真正对「审阅 agent 改动」这件事有用的只有上面 8 项；其余 90% 是仓库管理、分支工作流、编辑器装饰和商业云功能——那些该留给 Orca 自己。
