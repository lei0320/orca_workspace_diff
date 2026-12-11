# Workspace Diff

English | [简体中文](README.zh-CN.md)

An [Orca](https://github.com/orca-app/orca) plugin: a right-sidebar panel that shows the uncommitted changes of **every git repository in the focused workspace** as a GitHub-style diff — side-by-side or inline, kept live while your agents edit files.

![Split view, light theme, with the per-file history / restore / copy / open actions](docs/screenshots/split-light.png)

![Split view, dark theme](docs/screenshots/split-dark.png)

## Why

An Orca workspace is often several repositories at once (services, apps, a vendored library), and an agent session touches files across them. Orca's own review panes follow one repository at a time. This panel walks the whole workspace, groups changes per repository, and shows them in the diff reading layout people already know from GitHub — with the GitLens conveniences that make a long diff reviewable (blame, history, stashes, expand-context).

## Features

**Diff view**

- **Split or inline.** Two columns (before / after) with a `⇄` swap, or one line per change. Split is the default when the sidebar is wide enough; long lines wrap instead of scrolling sideways.
- **Word-level highlights** inside a changed line pair (GitHub's darker marks), toggleable, computed in the worker so switching views costs no refetch.
- **Expandable context.** Every gap between hunks carries a band that reveals 40 more lines per click (16 more levels), or the rest of the gap with Shift-click. The tail band reaches the end of the file.
- **Ignore whitespace.** Re-runs `git diff -w` per file.
- **Syntax highlighting** for ~30 languages via Shiki (the engine behind VS Code), tokens carrying both light and dark colors so a theme flip is one CSS variable.
- **Editor typography.** Code cells follow the editor's font, size and ligatures (`editor.readTypography`), updating live when they change.
- **Slab rendering.** A 4,000-row diff paints its first ~900 rows and grows as you scroll; rows nobody scrolls to are never built. Search and hunk jumps finish the table first.
- **Stay live.** Each repository is watched (`fs.watch`, 400 ms debounce); a session that writes or commits updates an open panel within a second, without losing the scroll position.
- **Jump between changes.** `↑`/`↓` walk every hunk of every loaded file, unfold the file they land in, flash the row, show the position (`3/12`), and wrap at the ends like VS Code's F7.

**Navigation and review**

- **Multi-repository.** Filter chips per repository, named by their path inside the workspace (`services/api` vs `apps/api`), `A`/`M`/`D`/`R` badges per file, per-file `+N −N` and a five-block diffstat.
- **Folder tree** with a per-status filter, plus a plain file list when you prefer it. A chip changes what is on screen, not what was fetched: the files it brings back are already in memory.
- **Viewed marks** (GitHub's checkbox) that auto-fold the file, survive a refresh, and clear themselves when the file changes again.
- **Per-file header actions**: open the file's history, restore it from `HEAD`, copy its path, open it in Orca's editor — and the Viewed box, which folds the file as it marks it.
- **Content search** in both layouts: the worker counts every match, so the counter is the whole diff's and a jump reaches a row no slab has built yet.
- **Per-line blame hover**, anchored under the side you point at, with the commit hash as a link into the file's history.
- **File history** — the commits that touched the file, each one viewable as a diff.
- **Stash list** (GitLens style) with per-file diffs out of the stash.

**Taking changes back out**

- **Revert picked lines.** Pick rows on a changed block and hit **Revert**: one write per file, and only the picked rows move — an added line disappears, a deleted line comes back where it was (a replaced pair does both). Commits and stashes are views, not work in progress, so their rows offer nothing to revert.
- **Safe by construction.** The worker re-reads the file, checks that every picked row still says what the panel showed (an agent writing meanwhile gets a `stale` refusal instead of a mangled file), keeps CRLF and the end-of-file newline that the diff never shows, writes once, and copies the previous bytes under `.git/orca-workspace-diff/`. Nothing is staged.
- **Restore a whole file.** The header of any tracked file has a restore button: two clicks and the file is back to its `HEAD` content (`git restore --worktree`, the index untouched).
- **Undo, step by step** — the bar offers *Undo this write* for 30 seconds after either action, and puts the previous bytes back. A pick that spanned files writes several files; undo takes them back one file per click.
- Conflicted, binary, deleted and oversized files refuse with a reason; a repository in the middle of a merge, rebase, cherry-pick or revert refuses too.

**Handing code to an agent**

- Pick rows (⌘/Ctrl-click or sweep), then **Add to chat**, **Copy**, or **drag the grip** into the composer: the selection becomes a fenced ```` ```diff ```` block naming the file (and the commit, when it came from a history view).
- Terminal-backed agents get the block typed into their terminal (never submitted); chats without a terminal, and frames where the clipboard is blocked, go through the worker to the system clipboard and say so.

**Housekeeping**

- Light and dark themes follow Orca's, and every panel string follows Orca's UI language (English / Chinese). Worker errors travel as codes, so they localize too.
- No runtime npm dependencies: Shiki and jsdiff are vendored (see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).

## Requirements

- Orca `>= 1.4.248` (the version that ships plugin API 1).
- `git` on the host, and the workspace on local disk (remote workspaces are reported, not browsed).

## Install

From GitHub — Orca prints an approval fingerprint listing what the plugin would be granted; re-run with it to accept:

```bash
orca plugin install lei0320/orca_workspace_diff --ref v0.24.15
orca plugin install lei0320/orca_workspace_diff --approve <fingerprint>
```

From a local clone, as a development plugin that reloads on edit:

```bash
git clone https://github.com/lei0320/orca_workspace_diff.git
cd orca_workspace_diff
orca plugin dev load .
```

Then open it from Orca's right sidebar → **工作区改动** (the sidebar label comes from the manifest and is a fixed string; the panel body follows your Orca language).

## Permissions

The plugin runs as a `trusted-worker`: its own Node.js process on the Orca host, with the git and filesystem access your user account already has. It declares:

| Capability | Why |
| --- | --- |
| `workspace:read` | Find the focused workspace, walk it for repositories, watch files |
| `agent:read` | Know which chat is focused, and whether it has a terminal to type into |
| `terminal:send` | Type a selected block into an agent terminal (never submits it) |
| `workspace:write` | Open a file in Orca's editor, resolve workspace paths |

Every git call is read-only (`diff`, `show`, `log`, `blame`, `stash show`, `status`, `ls-files`). Two buttons do write files — "撤销这些行" and "退回 HEAD 版本" — and each is a single write to one file, armed by a second click and undoable from the same place.

## How it works

```
src/worker.ts     trusted-worker: runs git, walks the workspace, watches files,
                  parses diffs, highlights lines, answers panel requests
src/diff.ts       pure unified-diff -> split-row parser (no I/O, no DOM)
src/highlight.ts  Shiki setup: one highlighter, both themes, per-line tokens
src/panel.html    the UI's markup and CSS
src/panel/        the page script as ES modules, no build step: main.js (DOM and events) and
                  the modules beside it — keys.ts (row keys, error text), gaps.ts (expand
                  bands, hunk headers), stats.ts (diffstat, summary line), fold.ts (which
                  files are folded), answers.ts (the bulk fetch queue), sections.ts, list.ts,
                  search.ts, stash.ts. The value-only ones are unit tested
src/vendor/       shiki.js, jsdiff.cjs, their type shims
```

- One answer may not exceed 1 MiB, so the panel loads a file's diff only when you open it (`diff.file`), and every answer is bounded; very large files come back with a truncation note.
- Rows are shaped for the two-column view by `src/diff.ts`: a change block pairs removed and added lines index by index, context lines duplicate to both sides, and only paired lines get word marks.
- The panel keeps per-file rows in a cache keyed by file plus options (whitespace), so folding, searching, and layout switches never re-ask git.

## Development

```bash
npm install
orca plugin types .     # writes .orca/types, which tsconfig.json extends
npm run typecheck       # tsc --noEmit
npm run test            # orca plugin test . — diff, panel, worker and writes tests
orca plugin dev load .  # load into Orca as a development plugin
orca plugin dev reload . --approve   # after editing
orca plugin shot . --panel workspace-diff --theme dark --out /tmp/shot.png
```

`orca plugin test` is unsandboxed and trusted — it runs this plugin's own tests, including an end-to-end pass that shells out to real `git` against throwaway repositories (multi-repo workspaces, untracked files, unborn HEAD, renames, non-ASCII paths, stashes, whitespace options, blame, history, selections). There is no CI: the tests need Orca's CLI on the machine.

Some notes that save time:

- `orca plugin validate .` fails while `node_modules/` exists inside the plugin folder (a symlink in `node_modules/.bin` trips the "no symlinks in plugin content" check). It passes on a clean clone, which is what Orca installs.
- `diff.blame`, `diff.stashes` and friends are called from the panel; `orca plugin dev request . diff.load` prints a real snapshot for debugging.

## Known limits

- The panel shows uncommitted work (working tree + index vs `HEAD`, plus untracked files). It is not a branch or commit-range diff.
- Remote workspaces are detected and reported, not browsed.
- Binary files and mode-only changes say so instead of showing a diff; merge commits have no single two-column diff and show a note.
- Writes are limited to taking changes out: revert picked lines, restore a file from `HEAD`, and one step of undo. No staging, no committing, no editing.

## License

MIT — see [LICENSE](LICENSE). Bundled third-party code and assets: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
