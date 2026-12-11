// Row keys and error text: the parts of the panel a node test can drive without a browser
// (src/panel.test.ts). Nothing here touches the DOM.

/** Every code src/worker.ts can answer with, in both languages: [zh, en]. */
export const ERRORS: Record<string, [string, string]> = {
  no_agent_terminal: ['当前聊天没有可写入的终端，已复制 — 粘贴到输入框（⌘V）', 'This chat has no writable terminal, so the block was copied — paste it into the input.'],
  empty_selection: ['没有选中内容。', 'Nothing selected.'],
  too_large: ['选区太大，无法粘贴 — 少选几行。', 'Selection is too large to paste — pick fewer lines.'],
  file_changed: ['文件已不在变更列表，请刷新。', 'File is no longer changed; refresh.'],
  remote_workspace: ['工作区不在本机（远程工作区？）', 'Workspace folder is not on this machine (remote workspace?)'],
  merge_commit: ['合并提交没有单一两列 diff，无法展示。', 'Merge commits have no single two-sided diff to show.'],
  no_history: ['该文件没有提交历史。', 'No commit history for this file.'],
  no_stashes: ['没有 Stash', 'No stashes'],
  no_stash: ['没有这个 Stash。', 'No such stash.'],
  conflict: ['仓库正在合并或变基，先结束再撤销。', 'A merge or rebase is in progress — finish it before reverting.'],
  file_deleted: ['文件已删除 — 用整个文件退回，而不是撤销行。', 'The file is deleted — restore the whole file instead of reverting lines.'],
  stale: ['文件已被改动，撤销已取消 — 刷新后再试。', 'The file changed since this view, so nothing was written. Refresh and try again.'],
  nothing: ['选中的行没有改动。', 'The picked lines have no changes.'],
  no_ref: ['没有这个版本。', 'No such revision.'],
  no_commit: ['这个提交没有改动该文件。', 'This commit does not touch the file.'],
  no_blame: ['这一行没有记录归属。', 'No blame for this line.'],
  outside_workspace: ['该文件在工作区之外。', 'That file is outside the workspace.'],
  restore_failed: ['git 拒绝了这次退回（未跟踪的文件没有历史版本）。', 'git refused the restore (an untracked file has no earlier version).'],
  binary: ['二进制文件 — 无文本 diff', 'Binary file — no text diff']
}

/** An unknown code is already a sentence: show it as it came. */
export function errorText(code: string | undefined, zh: boolean): string | undefined {
  const entry = code ? ERRORS[code] : undefined
  return entry ? entry[zh ? 0 : 1] : code
}

/**
 * A row key names its view: worktree, commit, or stash. Cached diffs are keyed by it, so
 * re-rendering (filter, repo chip, layout switch) never re-asks the worker for a file.
 */
export const FK = {
  worktree: (root: string, path: string): string => root + '\u0000' + path,
  commit: (base: string, hash: string): string => base + '\u0001c' + hash,
  stash: (root: string, ref: string, path: string): string => root + '\u0001s' + ref + '\u0001' + path,
  /** The worktree key a commit/stash view was opened from. */
  base: (key: string): string => key.split('\u0001')[0],
  /** Anything but a worktree view: commit and stash rows alike. */
  other: (key: string): boolean => key.includes('\u0001')
}

type Row = { left?: { n: number }; right?: { n: number } }

/** A row's identity inside its file: stable across re-renders and layout switches. */
export function rowId(row: Row): string {
  return (row.left ? row.left.n : '') + '-' + (row.right ? row.right.n : '')
}
