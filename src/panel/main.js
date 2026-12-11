// The panel's page script: DOM wiring, rendering, events. Pure helpers live beside it in
// keys.ts (row keys, error text) and gaps.ts (hunk headers, expand bands), so node tests can
// drive them without a browser; this file needs the frame and is covered by the CDP harness.
import { ERRORS, FK, errorText, rowId } from './keys.ts'
import { gapBefore, gluedToPrev, hunkHeader } from './gaps.ts'
import { statBlocks, summaryText } from './stats.ts'

      // The frame installs `orca` as a global already; never redeclare that name.
      const api = window.orca
      // Orca's own language decides every fixed string; English is the fallback.
      const ZH = (api.locale || '').toLowerCase().startsWith('zh')
      const L = ZH
        ? {
            panel: '工作区改动',
            reading: '正在读取变更',
            readingDetail: '正在读取工作区。',
            switching: '正在切换工作区',
            readingIn: (name) => '正在读取 ' + name + ' 的变更。',
            readFailed: '无法读取变更',
            noWorkspace: '未聚焦工作区',
            noWorkspaceDetail: '先打开一个工作区，再回到此面板。',
            noRepo: '没有 git 仓库',
            noRepoDetail: '此工作区里没有可展示 diff 的仓库。',
            clean: '没有未提交变更',
            cleanDetail: '工作区与 HEAD 一致；已提交的内容不在此面板。',
            noMatch: '没有匹配的文件',
            noMatchDetail: '清除筛选可查看全部变更文件。',
            loadingFile: '加载中…',
            expandN: (n) => `展开 ${n} 行`,
            bandTip: '点击展开 40 行；Shift-点击展开全部',
            wsTitle: '忽略空白变化',
            searchTitle: '搜索 diff 内容（回车跳到下一处）',
            searchNone: '无匹配',
            moreRows: (n) => `还有 ${n} 行`,
            treeTitle: '按文件夹分组',
            treeFoldTip: '点击收起/展开这个文件夹；Shift-点击整枝一起收起或展开',
            binaryTag: '二进制',
            uncommitted: '未提交',
            blameOpen: '点开这个提交',
            histTitle: '查看提交历史',
            viewed: '已读',
            viewedTitle: '标记为已读：文件改动后会自己取消',
            copyPath: '复制路径',
            openEditor: '在编辑器中打开',
            openNeedsWorkspace: '此工作区没有可用于打开编辑器的 id。',
            histBack: '返回列表',
            stashTitle: '查看 Stash 列表',
            stashNone: '没有 Stash',
            stashNoneDetail: '这个工作区的仓库都没有 stash。',
            stashBack: '返回文件列表',
            rel: (s) =>
              s < 60 ? '刚刚'
              : s < 3600 ? Math.floor(s / 60) + ' 分钟前'
              : s < 86400 ? Math.floor(s / 3600) + ' 小时前'
              : s < 2592000 ? Math.floor(s / 86400) + ' 天前'
              : s < 31536000 ? Math.floor(s / 2592000) + ' 个月前'
              : Math.floor(s / 31536000) + ' 年前',
            fileErr: '无法加载 diff：',
            oneFile: ' 个文件有变更',
            ofTotal: (all) => `（共 ${all} 个文件）`,
            cutRows: (n) => `已省略 ${n} 行（diff 过大）`,
            files: ' 个文件有变更',
            line: ' 行',
            lines: ' 行',
            collapse: '全部折叠',
            expand: '全部展开',
            allRepos: '全部仓库',
            pasted: (agent) => '已粘贴到 ' + agent,
            copied: '已复制 — 粘贴到聊天输入框（⌘V）',
            copiedShort: '已复制',
            copyBlocked: '此窗口禁止复制。',
            pickHint: '⌘/Ctrl 点击或扫选行加入对话；不按键可直接选中代码复制',
            revert: '撤销这些行',
            revertArm: (n) => `再次点击确认撤销 ${n} 行`,
            revertDone: (a) =>
              `已撤销：删去 ${a.removed} 行，恢复 ${a.restored} 行`,
            undo: '撤销这次写入',
            writeDone: '已写入',
            undoDone: '已恢复到写入前的内容',
            undoGone: '没有可撤销的写入',
            undoLeft: (n) => `已撤销一个文件，还有 ${n} 个写入可撤销`,
            restore: '退回 HEAD 版本',
            restoreArm: '再次点击确认退回整个文件',
            restoreDone: '文件已退回 HEAD',
            collapseFile: '折叠/展开该文件',
            noTextChanges: '此文件没有文本改动',
            truncated: 'Diff 过大，已截断，仅显示部分。',
            renamedFrom: '改自'
          }
        : {
            panel: 'Workspace Diff',
            reading: 'Reading changes',
            readingDetail: 'Reading the working tree.',
            switching: 'Switching workspace',
            readingIn: (name) => 'Reading changes in ' + name + '.',
            readFailed: 'Could not read changes',
            noWorkspace: 'No workspace focused',
            noWorkspaceDetail: 'Open a workspace, then come back to this panel.',
            noRepo: 'No git repository',
            noRepoDetail: 'This workspace has no repositories to diff.',
            clean: 'Nothing uncommitted',
            cleanDetail: 'Working tree matches HEAD; committed work is not shown here.',
            noMatch: 'No matching file',
            noMatchDetail: 'Clear the filter to see every changed file.',
            loadingFile: 'Loading…',
            expandN: (n) => `Expand ${n} lines`,
            bandTip: 'Click to expand 40 lines; Shift-click to expand the whole gap',
            wsTitle: 'Ignore whitespace changes',
            searchTitle: 'Search the diff content (Enter jumps to the next match)',
            searchNone: 'No matches',
            moreRows: (n) => `${n} more lines`,
            treeTitle: 'Group by folder',
            treeFoldTip: 'Click to fold this folder; Shift-click folds the whole branch',
            binaryTag: 'binary',
            uncommitted: 'Uncommitted',
            blameOpen: 'Open this commit',
            histTitle: 'Show file history',
            viewed: 'Viewed',
            viewedTitle: 'Mark as viewed; an edit to the file clears it',
            copyPath: 'Copy path',
            openEditor: 'Open in editor',
            openNeedsWorkspace: 'This workspace has no id to open an editor with.',
            histBack: 'Back to history',
            stashTitle: 'Show stashes',
            stashNone: 'No stashes',
            stashNoneDetail: 'No repository in this workspace has a stash.',
            stashBack: 'Back to the files',
            rel: (s) =>
              s < 60 ? 'just now'
              : s < 3600 ? Math.floor(s / 60) + ' minutes ago'
              : s < 86400 ? Math.floor(s / 3600) + ' hours ago'
              : s < 2592000 ? Math.floor(s / 86400) + ' days ago'
              : s < 31536000 ? Math.floor(s / 2592000) + ' months ago'
              : Math.floor(s / 31536000) + ' years ago',
            fileErr: 'Could not load diff: ',
            oneFile: ' file changed',
            ofTotal: (all) => (all === 1 ? ' of 1 file' : ` of ${all} files`),
            cutRows: (n) => `${n} rows omitted — diff too large`,
            files: ' files changed',
            line: ' line',
            lines: ' lines',
            collapse: 'Collapse all',
            expand: 'Expand all',
            allRepos: 'All repos',
            pasted: (agent) => 'Pasted into ' + agent,
            copied: 'Copied — paste into the chat',
            copiedShort: 'Copied',
            copyBlocked: 'Copy is blocked in this window.',
            pickHint: '⌘/Ctrl-click or sweep rows to pick; without it, select code to copy',
            revert: 'Revert these lines',
            revertArm: (n) => `Click again to revert ${n} ${n === 1 ? 'line' : 'lines'}`,
            revertDone: (a) => `Reverted: ${a.removed} removed, ${a.restored} back`,
            undo: 'Undo this write',
            writeDone: 'Written',
            undoDone: 'Restored the file as it was before the write',
            undoGone: 'Nothing to undo',
            undoLeft: (n) => `Undid one file, ${n} more write${n > 1 ? 's' : ''} to undo`,
            restore: 'Restore HEAD version',
            restoreArm: 'Click again to restore the whole file',
            restoreDone: 'File restored from HEAD',
            collapseFile: 'Collapse or expand this file',
            noTextChanges: 'No text changes in this file',
            truncated: 'Diff truncated — too large for one view.',
            renamedFrom: 'from'
          }
      // Error codes live in src/panel/keys.ts so the table can be tested in node.
      const localize = (code) => errorText(code, ZH)
      // Orca renders the tab title from the manifest (a plain string, no locale
      // support), so only the html <title> and the placeholder can follow the UI language.
      document.title = L.panel
      document.getElementById('wsname').textContent = L.panel
      const state = {
        data: null,
        // Snapshot stamp: an identical push must not rebuild the view.
        stamp: null,
        error: null,
        repo: 'all',
        gen: 0,
        active: null,
        loading: false,
        token: 0,
        queue: [],
        inflight: 0,
        scrollTarget: null,
        loaded: {},
        sections: new Map(),
        // Picked rows, per file: the ids chosen, the rows behind them, and repo/path.
        sel: new Map(),
        rows: new Map(),
        meta: new Map(),
        anchor: null,
        // The prefetched selection block the drag handle carries (built by the worker).
        selBlock: '',
        noTerminal: false,
        blockTimer: null,
        // The row the last change-jump landed on; the next jump moves from here.
        navEl: null,
        // A row sweep in progress: the row the drag started on and the ids it currently covers.
        drag: null,
        swept: false,
        // A write to the working tree is armed by a first click and never by one alone.
        revertArm: 0,
        revertTimer: null,
        // Moments after a write the bar offers the worker's one step of undo.
        undoReady: 0,
        undoTimer: null,
        query: '',
        // File keys the reader collapsed by hand; a re-render keeps them folded.
        collapsed: new Set(),
        // File keys the reader folded or unfolded by hand: the Viewed auto-fold defers to them.
        handFold: new Set(),
        // The GitLens-style stash view: a whole-panel toggle, answers cached per generation.
        stashView: false,
        stashCache: new Map(),
        // File keys whose commit history is open (GitLens's file history view).
        hist: new Map(),
        // Set the moment a workspace switch is seen, so render can say what it is loading.
        pendingName: '',
        // A repository changed while the panel was hidden; reload when it is in sight again.
        dirty: false,
        loadSeq: 0,
        // A narrow sidebar has no room for two columns; the buttons still force either way.
        swap: localStorage.getItem('wd-swap') === '1',
        // GitLens-style whitespace hiding, kept across panel opens.
        ws: localStorage.getItem('wd-ws') !== '0',
        // Word-level highlight rendering (the marks themselves ship with the rows).
        words: localStorage.getItem('wd-words') !== '0',
        // GitLens-style content search over the rendered rows.
        search: '',
        // Built-row marks (CDP harness reads them) and the worker's full hit list for jumps.
        hits: [],
        hitList: [],
        hitCur: -1,
        // The status filter: '' shows every kind, else the single kind picked.
        status: '',
        // GitHub's "Viewed" per file: key -> the diff it was read at, so an edit re-opens it.
        viewed: readViewed(),
        // The grouped file list (GitLens's tree view).
        tree: localStorage.getItem('wd-tree') === '1',
        treeFold: readTreeFold(),
        // The last rendered file list, so a folder toggle can re-render the tree alone.
        listArgs: null,
        split: window.innerWidth >= 560
      }

      const $ = (id) => document.getElementById(id)
      // The two write actions are labelled from the locale like every other fixed string.
      $('sel-revert').textContent = L.revert
      $('sel-undo').textContent = L.undo
      if (ZH) {
        $('filter').placeholder = '筛选文件'
        $('filter').setAttribute('aria-label', '筛选文件')
        $('sel-chat').textContent = '添加到对话'
        $('sel-copy').textContent = '复制'
        $('sel-clear').textContent = '清除'
        $('mode-split').title = '并排显示新旧两列'
        $('mode-inline').title = '每行只显示一次'
        $('swap').title = '交换左右两列'
        $('wsbtn').title = L.wsTitle
        $('wordsbtn').title = '词级高亮'
        $('sbtn').title = L.searchTitle
        $('sinput').placeholder = '搜索 diff 内容'
        $('sinput').setAttribute('aria-label', '搜索 diff 内容')
        $('treebtn').title = L.treeTitle
        $('stashbtn').title = L.stashTitle
        $('stashbtn').setAttribute('aria-label', L.stashTitle)
        $('prevChange').title = '上一处改动'
        $('nextChange').title = '下一处改动'
        $('swap').setAttribute('aria-label', '交换两列')
        $('refresh').title = '重新加载变更'
        $('sel-chat').title = '把这些行发给代理终端；Orca 原生聊天则复制'
        $('sel-drag').title = '拖到聊天输入框，引用此选区'
        $('sel-copy').title = '复制这些行'
        $('sel-clear').title = '清除选择（Esc）'
        $('branch').title = '当前分支'
        $('branch').setAttribute('aria-label', '当前分支')
        $('refresh').setAttribute('aria-label', '重新加载变更')
        $('sbtn').setAttribute('aria-label', '搜索 diff 内容')
        $('treebtn').setAttribute('aria-label', L.treeTitle)
        $('wsbtn').setAttribute('aria-label', L.wsTitle)
        $('wordsbtn').setAttribute('aria-label', '词级高亮')
        $('mode-split').setAttribute('aria-label', '并排显示新旧两列')
        $('mode-inline').setAttribute('aria-label', '每行只显示一次')
        $('prevChange').setAttribute('aria-label', '上一处改动')
        $('nextChange').setAttribute('aria-label', '下一处改动')
        document.documentElement.lang = 'zh-CN'
      }
      function el(tag, cls, text) {
        const node = document.createElement(tag)
        if (cls) node.className = cls
        if (text != null) node.textContent = text
        return node
      }

      function allFiles() {
        const out = []
        for (const repo of state.data ? state.data.repos : []) {
          for (const file of repo.files) out.push({ repo: repo.name, root: repo.path, file })
        }
        return out
      }

      function cellClass(cell) {
        return cell ? cell.kind : 'gap'
      }

      function codeCell(cell, side) {
        const td = el('td', 'code ' + cellClass(cell) + ' ' + side)
        const pane = el('div', 'ln ' + side)
        if (cell) fillCode(pane, cell)
        pane.scrollLeft = 0
        td.append(pane)
        return td
      }

      // A changed line's words carry their own marks (GitHub's darker word tint); Shiki tokens
      // carry both themes' colors, and the two overlap by splitting tokens at mark boundaries.
      function tokSpan(text, tok, mark) {
        const span = el('span', mark ? 'w-' + mark + ' tok' : 'tok', text)
        if (tok.l) span.style.setProperty('--shk-l', tok.l)
        if (tok.d) span.style.setProperty('--shk-d', tok.d)
        return span
      }

      function fillCode(node, cell) {
        const segs = cell.segs && state.words ? cell.segs : null
        if (cell.toks && cell.toks.reduce((n, t) => n + t.t.length, 0) === cell.text.length) {
          if (segs) {
            let si = 0
            let sp = 0
            let seg = segs[0]
            for (const tok of cell.toks) {
              for (let tp = 0; tp < tok.t.length; ) {
                if (!seg) return // tokens longer than segs should not happen; text loss beats garbage
                const take = Math.min(seg.v.length - sp, tok.t.length - tp)
                node.append(tokSpan(tok.t.slice(tp, tp + take), tok, seg.k))
                tp += take
                sp += take
                if (sp >= seg.v.length) {
                  seg = segs[++si]
                  sp = 0
                }
              }
            }
            return
          }
          for (const tok of cell.toks) node.append(tokSpan(tok.t, tok))
          return
        }
        if (segs) {
          for (const seg of segs) node.append(el('span', 'w-' + seg.k, seg.v))
        } else node.textContent = cell.text
      }

      function picked(key) {
        let ids = state.sel.get(key)
        if (!ids) {
          ids = new Set()
          state.sel.set(key, ids)
        }
        return ids
      }

      function tagRow(tr, row, key) {
        const id = rowId(row)
        tr.dataset.row = id
        tr.dataset.key = key
        // Which physical cell holds each side; the blame tooltip anchors under the hovered one.
        tr.dataset.oldCell = String(state.swap ? 3 : 1)
        tr.dataset.newCell = String(state.swap ? 1 : 3)
        let rows = state.rows.get(key)
        if (!rows) {
          rows = new Map()
          state.rows.set(key, rows)
        }
        rows.set(id, row)
        if (picked(key).has(id)) tr.classList.add('sel')
        return tr
      }

      function rowEl(row, key, hunk) {
        const tr = tagRow(el('tr'), row, key)
        tr.dataset.hunk = String(hunk)
        // Swapped: the new side comes first; the colgroup is symmetric so widths still line up.
        const cells = [
          el('td', 'num ' + cellClass(row.left), row.left ? String(row.left.n) : ''),
          codeCell(row.left, 'left'),
          el('td', 'num ' + cellClass(row.right), row.right ? String(row.right.n) : ''),
          codeCell(row.right, 'right')
        ]
        tr.append(...(state.swap ? [cells[2], cells[3], cells[0], cells[1]] : cells))
        return tr
      }

      // One row per side in split mode; one row per line (as GitHub's unified view) otherwise.
      // Both halves of a change block share the parent row's id, so a pick keeps the pair together.
      function inlineRows(row, tbody, key, hunk) {
        // A context line lives on both sides with the same text: render it once (GitHub's
        // unified view shows one number, the new side's).
        const cells = row.left && row.right && row.left.kind === 'ctx' && row.right.kind === 'ctx'
          ? [row.right]
          : [row.left, row.right].filter(Boolean)
        for (const cell of cells) {
          const tr = tagRow(el('tr'), row, key)
          tr.dataset.hunk = String(hunk)
          const mark = cell.kind === 'add' ? '+' : cell.kind === 'del' ? '-' : ' '
          const code = el('td', 'code ' + cell.kind)
          fillCode(code, cell)
          tr.append(el('td', 'num ' + cell.kind, String(cell.n)), el('td', 'mark ' + cell.kind, mark), code)
          tbody.append(tr)
        }
      }

      function gapRow(count, from, ofrom, hunkIdx, key) {
        const tr = el('tr', 'gaprow')
        const td = el('td', 'gapband')
        td.append(el('span', 'pill', L.expandN(count)))
        td.colSpan = state.split ? 4 : 3
        td.title = L.bandTip
        td.dataset.from = String(from)
        td.dataset.ofrom = String(ofrom)
        td.dataset.count = String(count)
        td.dataset.hunk = String(hunkIdx)
        td.tabIndex = 0
        td.setAttribute('role', 'button')
        td.setAttribute('aria-label', L.expandN(count))
        td.onclick = (event) => expandGap(td, key, event.shiftKey)
        td.onkeydown = (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          expandGap(td, key, event.shiftKey)
        }
        tr.append(td)
        return tr
      }

      // GitHub's expand band, one gap at a time: the band knows both sides' line numbers,
      // so a click fetches only its own skipped lines from the worktree and splices them
      // into the answer — re-renders (split switch, word toggle) keep them. Headers are
      // recomputed because a grown hunk owns more rows than git reported.
      async function expandGap(td, key, all) {
        const meta = state.meta.get(key)
        const answer = state.loaded[key]
        if (!meta || !answer?.file) return
        const from = Number(td.dataset.from)
        const hunkIdx = Number(td.dataset.hunk)
        const take = Math.min(Number(td.dataset.count), all ? 2000 : 40)
        const ofrom = Number(td.dataset.ofrom)
        try {
          const ask = (side) =>
            api.plugin.request('diff.context', { gen: state.gen, root: meta.root, path: meta.path, from: side === 'old' ? ofrom : from, count: take, side })
          // A hunk that changed the line count leaves the two sides on different numbers: the old
          // cells then hold HEAD's lines, not the worktree's.
          const [res, old] = await Promise.all([ask('new'), ofrom === from ? null : ask('old')])
          if (!res.lines?.length) return
          const hunk = answer.file.hunks[hunkIdx - 1] ?? answer.file.hunks[0]
          if (!hunk) return
          const rows = res.lines.map((text, i) => ({
            // A drifted gap asks HEAD for the old side; a HEAD that moved on may be shorter.
            left: { n: ofrom + i, text: old ? old.lines?.[i] ?? '' : text, kind: 'ctx' },
            right: { n: from + i, text, kind: 'ctx' }
          }))
          if (hunkIdx === 0) hunk.rows.unshift(...rows)
          else hunk.rows.push(...rows)
          if (hunkIdx === answer.file.hunks.length) {
            answer.file.after = Math.max(0, (answer.file.after || 0) - rows.length)
          }
          hunk.header = headerOf(hunk)
          // Through the shared re-render gate, so open history views survive and the search
          // marks (which live in the old rows) are applied again.
          rerender(key)
        } catch {
          // A failed fetch keeps the band; the click can be repeated.
        }
      }

      function headerOf(hunk) {
        return hunkHeader(hunk.header, hunk.rows)
      }

      function diffTable(file, key) {
        if (file.binary) return el('div', 'note', localize('binary'))
        if (!file.hunks.length) return el('div', 'note', L.noTextChanges)
        const tbody = el('tbody')
        // table-layout: fixed sizes columns from the first row, and the first row here is
        // the colspan hunk header — so the widths must come from a colgroup instead.
        const widths = state.split
          ? ['3.4em', 'calc(50% - 3.4em)', '3.4em', 'calc(50% - 3.4em)']
          : ['3.4em', '1.25em', 'calc(100% - 4.65em)']
        const colgroup = el('colgroup')
        for (const width of widths) {
          const col = el('col')
          col.style.width = width
          colgroup.append(col)
        }
        const table = el('table', state.split ? 'split' : 'inline')
        table.append(colgroup, tbody)
        // A commit-diff view has no expand bands: gap lines would come from the worktree, not
        // that commit, so the bands would lie.
        const bands = !FK.other(key)
        const totalRows = file.hunks.reduce((sum, hunk) => sum + hunk.rows.length, 0)
        // Big files paint in slabs: the first ~900 rows now, the rest when the marker row
        // comes near the viewport. Rows a diff never scrolls to are never built at all.
        const SLAB = 900
        const prog = { h: 0, r: 0, pl: 0, pr: 0, rows: 0 }
        const emit = (budget) => {
          let spent = 0
          while (prog.h < file.hunks.length && spent < budget) {
            const hunk = file.hunks[prog.h]
            if (prog.r === 0) {
              const first = hunk.rows[0]
              // The band above this hunk, and whether the `@@` row is still its own (both are
              // arithmetic: see src/panel/gaps.ts).
              const gap = gapBefore(first, prog.pl, prog.pr)
              if (gap > 0 && bands) tbody.append(gapRow(gap, prog.pr + 1, prog.pl + 1, prog.h, key))
              if (!gluedToPrev(first, prog.pl, prog.pr)) {
                const tr = el('tr')
                const td = el('td', 'hunk', hunk.header)
                td.colSpan = state.split ? 4 : 3
                tr.append(td)
                tbody.append(tr)
              }
            }
            while (prog.r < hunk.rows.length && spent < budget) {
              const row = hunk.rows[prog.r]
              if (row.left) prog.pl = row.left.n
              if (row.right) prog.pr = row.right.n
              state.split ? tbody.append(rowEl(row, key, prog.h)) : inlineRows(row, tbody, key, prog.h)
              prog.r++
              prog.rows++
              spent++
            }
            if (prog.r === hunk.rows.length) {
              prog.h++
              prog.r = 0
            }
          }
          const done = prog.h === file.hunks.length
          if (done && file.after && bands) {
            tbody.append(gapRow(file.after, prog.pr + 1, prog.pl + 1, file.hunks.length, key))
          }
          return done
        }
        if (totalRows <= SLAB * 2) {
          emit(Infinity)
        } else {
          emit(SLAB)
          const marker = el('tr', 'morerow')
          const cell = el('td', 'moreband', L.moreRows(totalRows - prog.rows))
          cell.colSpan = state.split ? 4 : 3
          marker.append(cell)
          table.__sentinel = marker
          table.__chunk = () => {
            const done = emit(SLAB)
            if (done) {
              chunkObserver.unobserve(marker)
              marker.remove()
              table.__sentinel = null
              table.__chunk = null
            } else {
              cell.textContent = L.moreRows(totalRows - prog.rows)
              tbody.append(marker)
            }
            return done
          }
          tbody.append(marker)
          chunkObserver.observe(marker)
        }
        const wrap = el('div', 'tblwrap')
        wrap.append(table)
        return wrap
      }

      // Row keys name their view; the table itself lives in src/panel/keys.ts.
      const fileKey = (entry) => FK.worktree(entry.root, entry.file.path)

      // A stored diff a reader has already gone through: the stamps live in localStorage.
      function readViewed() {
        try {
          const raw = JSON.parse(localStorage.getItem('wd-viewed') || '{}')
          return new Map(Object.entries(raw).filter(([, stamp]) => typeof stamp === 'string'))
        } catch (error) {
          return new Map()
        }
      }

      // The worker's content stamp: counts alone would keep the tick after an equal-size edit.
      function viewedStamp(entry) {
        const file = entry.file
        return file.stamp || file.status + ':' + file.additions + ':' + file.deletions
      }

      function isViewed(entry) {
        return state.viewed.get(fileKey(entry)) === viewedStamp(entry)
      }

      function saveViewed() {
        localStorage.setItem('wd-viewed', JSON.stringify(Object.fromEntries(state.viewed)))
      }

      function setViewed(entry, viewed) {
        const key = fileKey(entry)
        if (viewed) state.viewed.set(key, viewedStamp(entry))
        else state.viewed.delete(key)
        saveViewed()
        for (const section of state.sections.values()) {
          if (section.dataset.key !== key) continue
          section.classList.toggle('seen', viewed)
          // Ticking Viewed folds the file right away, unticking opens it — unless the
          // reader's own fold state says otherwise.
          if (!state.handFold.has(key)) setCollapsed(section, viewed)
        }
        for (const row of document.querySelectorAll('.frow')) {
          if (row.dataset.key === key) row.classList.toggle('seen', viewed)
        }
      }

      function setCollapsed(section, collapsed, byHand) {
        section.classList.toggle('collapsed', collapsed)
        section.querySelector('.fhead').setAttribute('aria-expanded', String(!collapsed))
        const key = section.dataset.key
        if (key) collapsed ? state.collapsed.add(key) : state.collapsed.delete(key)
        if (key && byHand) state.handFold.add(key)
        // Folding one file by hand must show on the all-files button too.
        updateFoldToggle()
      }

      function toggleSection(section) {
        setCollapsed(section, !section.classList.contains('collapsed'), true)
      }

      /** GitHub's five-block diffstat: green share of the additions, red for deletions. */
      function statBar(add, del) {
        const bar = el('span', 'stat')
        for (const kind of statBlocks(add, del)) bar.append(el('i', kind))
        return bar
      }

      // vscode-codicons (MIT), copied verbatim — the same set the rest of the header uses.
      const ICON_COPY = '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3 5V12.73C2.4 12.38 2 11.74 2 11V5C2 2.79 3.79 1 6 1H9C9.74 1 10.38 1.4 10.73 2H6C4.35 2 3 3.35 3 5ZM11 15H6C4.897 15 4 14.103 4 13V5C4 3.897 4.897 3 6 3H11C12.103 3 13 3.897 13 5V13C13 14.103 12.103 15 11 15ZM12 5C12 4.448 11.552 4 11 4H6C5.448 4 5 4.448 5 5V13C5 13.552 5.448 14 6 14H11C11.552 14 12 13.552 12 13V5Z"/></svg>'
      // A left-turning arrow: the shape every "put this back" button uses.
      const ICON_REVERT = '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 5.5H9.25A3.25 3.25 0 0 1 9.25 12H6.5v-1h2.75a2.25 2.25 0 0 0 0-4.5H4.5v1.75L1.75 5.5 4.5 2.75V5.5Z"/></svg>'
      const ICON_OPEN = '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M8.58594 1.00098C8.98394 1.00098 9.36646 1.15943 9.64746 1.44043L12.5605 4.35352C12.8415 4.63552 13.001 5.01704 13.001 5.41504V13.001C13.001 14.106 12.106 15.001 11.001 15.001H5.00098C3.89599 15.001 3.00098 14.106 3.00098 13.001V6.00098H4.00098V13.001C4.00098 13.553 4.44899 14.001 5.00098 14.001H11.001C11.553 14.001 12.001 13.553 12.001 13.001V6.00098H9.50098C8.67299 6.00096 8.00098 5.32897 8.00098 4.50098V2.00098C7.99198 1.97699 7.98265 1.9527 7.97266 1.92871C7.89674 1.74704 7.78717 1.5812 7.64746 1.44238L7.20605 1.00098H8.58594ZM9 4.5C9 4.776 9.224 5 9.5 5H11.793L9 2.20703V4.5Z"/><path d="M4.5 0C4.63299 0 4.75952 0.0534683 4.85352 0.147461L6.85352 2.14746C6.90042 2.19336 6.93789 2.24775 6.96289 2.30859C6.98789 2.36959 7.00097 2.43498 7.00098 2.50098C7.00098 2.56698 6.98789 2.63236 6.96289 2.69336C6.93789 2.75323 6.90043 2.80956 6.85352 2.85547L4.85352 4.85547C4.75956 4.94917 4.63278 5.00195 4.5 5.00195C4.36722 5.00195 4.24044 4.94917 4.14648 4.85547C4.05248 4.76147 3.99902 4.63398 3.99902 4.50098C3.99903 4.36799 4.05249 4.24146 4.14648 4.14746L5.29297 3.00098H2.5C2.10201 3.00098 1.72045 3.15944 1.43945 3.44043C1.15846 3.72242 1.00001 4.10298 1 4.50098V5.50098C1 5.63398 0.947516 5.76147 0.853516 5.85547C0.759563 5.94817 0.632774 6.00098 0.5 6.00098C0.367225 6.00098 0.240437 5.94917 0.146484 5.85547C0.0534844 5.76147 0 5.63398 0 5.50098V4.50098C6.17892e-06 3.83799 0.263427 3.20239 0.732422 2.7334C1.20142 2.26441 1.83701 2.00098 2.5 2.00098H5.29297L4.14648 0.855469C4.05248 0.761469 3.99902 0.633977 3.99902 0.500977C3.99903 0.367985 4.05249 0.241455 4.14648 0.147461C4.24048 0.0534683 4.36701 0 4.5 0Z"/></svg>'

      // A header action: the icon, the tooltip, and a short "done" flash instead of a toast.
      function headerAction(title, icon) {
        const btn = el('button', 'histbtn')
        btn.type = 'button'
        btn.title = title
        btn.setAttribute('aria-label', title)
        btn.innerHTML = icon
        return btn
      }

      function flashAction(btn, note, title) {
        btn.title = note
        btn.classList.add('flash')
        clearTimeout(btn.flashTimer)
        btn.flashTimer = setTimeout(() => {
          btn.classList.remove('flash')
          btn.title = title
        }, 1200)
      }

      // Orca opens the file in one of its own editor tabs; the panel never writes to disk.
      async function openInEditor(entry) {
        const workspace = state.data && state.data.workspace
        if (!workspace || !workspace.workspaceId) return L.openNeedsWorkspace
        try {
          const answer = await api.plugin.request('diff.open', {
            workspaceId: workspace.workspaceId,
            root: entry.root,
            path: entry.file.path
          })
          if (answer && answer.opened) return null
          return answer && answer.error ? answer.error : L.openNeedsWorkspace
        } catch (error) {
          return error && error.message ? error.message : String(error)
        }
      }

      function fileSection(entry, index, multi) {
        const file = entry.file
        const key = fileKey(entry)
        const section = el('section', 'file')
        section.id = 'file-' + index
        section.dataset.key = key
        const head = el('div', 'fhead')
        head.title = L.collapseFile
        head.setAttribute('role', 'button')
        head.setAttribute('tabindex', '0')
        head.setAttribute('aria-expanded', 'true')
        head.onclick = () => toggleSection(section)
        head.onkeydown = (event) => {
          if (event.target !== head) return // a button inside the header keeps its own keys
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          toggleSection(section)
        }
        const chev = el('span', 'chev', '')
        chev.innerHTML = '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3.14598 5.85423L7.64598 10.3542C7.84098 10.5492 8.15798 10.5492 8.35298 10.3542L12.853 5.85423C13.048 5.65923 13.048 5.34223 12.853 5.14723C12.658 4.95223 12.341 4.95223 12.146 5.14723L7.99998 9.29323L3.85398 5.14723C3.65898 4.95223 3.34198 4.95223 3.14698 5.14723C2.95198 5.34223 2.95098 5.65923 3.14598 5.85423Z"/></svg>'
        head.append(chev, el('span', 'badge st-' + file.status, file.status))
        head.append(el('span', 'fpath', multi ? entry.repo + '/' + file.path : file.path))
        if (file.oldPath) head.append(el('span', 'oldpath', L.renamedFrom + ' ' + file.oldPath))
        const stat = el('span', 'fstat')
        if (file.binary) stat.append(el('span', 'bintag', L.binaryTag))
        else
          stat.append(
            el('span', 'coarse add-count', '+' + file.additions),
            el('span', 'coarse del-count', '−' + file.deletions),
            statBar(file.additions, file.deletions)
          )
        head.append(stat)
        // GitLens's file history: the commits that touched this file, newest first.
        const hist = el('button', 'histbtn')
        hist.type = 'button'
        hist.title = L.histTitle
        hist.setAttribute('aria-label', L.histTitle)
        hist.innerHTML =
          '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M7.99909 3C10.7605 3 12.9991 5.23858 12.9991 8C12.9991 10.7614 10.7605 13 7.99909 13C5.39117 13 3.2491 11.003 3.0195 8.45512C2.99471 8.1801 2.75167 7.97723 2.47664 8.00202C2.20161 8.0268 1.99875 8.26985 2.02353 8.54488C2.29916 11.6035 4.86898 14 7.99909 14C11.3128 14 13.9991 11.3137 13.9991 8C13.9991 4.68629 11.3128 2 7.99909 2C6.20656 2 4.59815 2.78613 3.49909 4.03138V2.5C3.49909 2.22386 3.27524 2 2.99909 2C2.72295 2 2.49909 2.22386 2.49909 2.5V5.5C2.49909 5.77614 2.72295 6 2.99909 6H3.08812C3.09498 6.00014 3.10184 6.00014 3.10868 6H5.99909C6.27524 6 6.49909 5.77614 6.49909 5.5C6.49909 5.22386 6.27524 5 5.99909 5H3.99863C4.91128 3.78495 6.36382 3 7.99909 3ZM7.99909 5.5C7.99909 5.22386 7.77524 5 7.49909 5C7.22295 5 6.99909 5.22386 6.99909 5.5V8.5C6.99909 8.77614 7.22295 9 7.49909 9H9.49909C9.77524 9 9.99909 8.77614 9.99909 8.5C9.99909 8.22386 9.77524 8 9.49909 8H7.99909V5.5Z"/></svg>'
        if (state.hist.has(key)) hist.classList.add('on')
        hist.onclick = (event) => {
          event.stopPropagation()
          toggleHistory(entry, key, section, hist)
        }
        head.append(hist)
        // GitLens's `Restore Changes`: the whole file back to HEAD, worktree only. A write
        // on one click is a trap, so the first click only arms it.
        if (file.status !== 'A') {
          const back = headerAction(L.restore, ICON_REVERT)
          let armed = false
          back.onclick = async (event) => {
            event.stopPropagation()
            const disarmed = () => {
              armed = false
              back.classList.remove('armed')
              back.title = L.restore
              back.setAttribute('aria-label', L.restore)
            }
            if (!armed) {
              armed = true
              back.classList.add('armed')
              back.title = L.restoreArm
              back.setAttribute('aria-label', L.restoreArm)
              setTimeout(disarmed, 4000)
              return
            }
            disarmed()
            const answer = await api.plugin.request('diff.restore', { gen: state.gen, root: entry.root, path: file.path })
            if (answer.stale) return flashAction(back, localize('stale'), L.restore)
            if (answer.error) return flashAction(back, localize(answer.error), L.restore)
            offerUndo()
            flashAction(back, L.restoreDone, L.restore)
            load()
          }
          head.append(back)
        }
        const label = multi ? entry.repo + '/' + file.path : file.path
        const copyBtn = headerAction(L.copyPath, ICON_COPY)
        copyBtn.onclick = async (event) => {
          event.stopPropagation()
          // The frame blocks clipboard writes; the worker's pbcopy route does not (0.17.3 lesson).
          const answer = await api.plugin.request('diff.copy', { text: label })
          const copied = answer.copied || (!answer.error && (await copyText(label)))
          flashAction(copyBtn, copied ? L.copiedShort : L.copyBlocked, L.copyPath)
        }
        const openBtn = headerAction(L.openEditor, ICON_OPEN)
        openBtn.onclick = async (event) => {
          event.stopPropagation()
          const note = await openInEditor(entry)
          if (note) flashAction(openBtn, note, L.openEditor)
        }
        head.append(copyBtn, openBtn)
        const seen = el('label', 'seenbox')
        seen.title = L.viewedTitle
        seen.onclick = (event) => event.stopPropagation()
        const seenBox = document.createElement('input')
        seenBox.type = 'checkbox'
        seenBox.checked = isViewed(entry)
        seenBox.onchange = () => setViewed(entry, seenBox.checked)
        seen.append(seenBox, el('span', null, L.viewed))
        head.append(seen)
        if (isViewed(entry)) section.classList.add('seen')
        section.append(head)
        if (state.collapsed.has(key)) setCollapsed(section, true)
        // A file the reader marked Viewed arrives folded; re-opening is one click on the
        // dimmed header. A hand fold (either direction) always wins: the auto-fold applies
        // only to files the reader never folded by hand.
        else if (isViewed(entry) && !state.handFold.has(key)) setCollapsed(section, true)
        const body = el('div', 'body')
        const cached = state.loaded[key]
        if (cached) fillBody(body, cached, key)
        else body.textContent = L.loadingFile
        section.append(body)
        state.sections.set(key, section)
        state.meta.set(key, { repo: entry.repo, root: entry.root, path: entry.file.path })
        return section
      }

      // Truncation is a number the reader can act on: say how much is missing.
      function cutNote(answer) {
        return answer.cut ? L.cutRows(answer.cut) : L.truncated
      }

      function fillBody(body, answer, key) {
        body.textContent = ''
        if (answer.error) return body.append(el('div', 'note', localize(answer.error)))
        body.append(diffTable(answer.file, key))
        if (answer.truncated) body.append(el('div', 'note', cutNote(answer)))
        settle()
      }

      // Re-draws a file's section in whatever view it is in right now. A worktree answer that
      // lands while the history view is open is only stored; overwriting the view would close it.
      function rerender(key) {
        const section = state.sections.get(key)
        if (!section) return
        const st = state.hist.get(key)
        if (!st) {
          const answer = state.loaded[key]
          if (answer) fillBody(section.querySelector('.body'), answer, key)
        } else if (st.commit) {
          const answer = state.loaded[FK.commit(key, st.commit)]
          if (answer) drawCommit(key, section, st.commit, answer)
        }
        // a history list needs no re-render: it is layout- and words-insensitive
        scheduleSearch()
      }

      // GitLens-style content search: the worker counts and locates every match, so Enter can
      // reach a row no slab has built yet; marks only land on rows that are (a re-render calls
      // scheduleSearch to paint them again).
      let searchTimer = 0
      function scheduleSearch() {
        clearTimeout(searchTimer)
        searchTimer = setTimeout(applySearch, 60)
      }

      // Splits each text node around the matches that fall inside it, so a match spanning two
      // Shiki tokens still marks. A cross-node match becomes one mark per node: two Enter stops
      // for one visible match, which the counter also counts.
      function wrapMatches(nodes, spans) {
        for (const { node, start } of nodes) {
          const end = start + node.nodeValue.length
          const local = []
          for (const [s, e] of spans) {
            const a = Math.max(s, start)
            const b = Math.min(e, end)
            if (a < b) local.push([a - start, b - start])
          }
          if (!local.length) continue
          const text = node.nodeValue
          const frag = document.createDocumentFragment()
          let pos = 0
          for (const [a, b] of local) {
            if (a > pos) frag.append(document.createTextNode(text.slice(pos, a)))
            frag.append(el('mark', 'hit', text.slice(a, b)))
            pos = b
          }
          if (pos < text.length) frag.append(document.createTextNode(text.slice(pos)))
          node.parentNode.replaceChild(frag, node)
        }
      }

      function clearHits() {
        for (const mark of document.querySelectorAll('#diff mark.hit')) {
          const parent = mark.parentNode
          parent.replaceChild(document.createTextNode(mark.textContent), mark)
          parent.normalize()
        }
      }

      // A lazily built table renders its next slab when its marker row comes near the
      // viewport, so a 10,000-row diff only ever holds the rows the reader scrolled past.
      const chunkObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            const table = entry.target.closest('table')
            if (table && table.__chunk) table.__chunk()
          }
        },
        { rootMargin: '900px 0px' }
      )

      // Finish the slabs that cover what the reader is about to see (scroll restores,
      // section opens). `flushAll` instead builds every pending row — the honest state for
      // search and hunk navigation, which walk the whole table.
      function settle() {
        const scroller = document.scrollingElement
        const scroll = scroller ? scroller.scrollTop : 0
        // While a reload restores the reader's scroll target, slabs must cover THAT spot,
        // not the clamped position the half-built page currently sits at.
        const base = state.scrollTarget != null ? state.scrollTarget : scroll
        const limit = base + window.innerHeight * 2
        for (const table of document.querySelectorAll('#diff table.split, #diff table.inline')) {
          if (!table.__chunk) continue
          // A folded file's body is display:none, so every rect reads as 0 — "at the top".
          if (!table.getClientRects().length) continue
          // rect.top is viewport-relative, the limit is document-absolute: add the scroll back.
          while (table.__sentinel && table.__sentinel.getBoundingClientRect().top + scroll < limit) table.__chunk()
        }
      }

      function flushAll() {
        for (const table of document.querySelectorAll('#diff table.split, #diff table.inline')) {
          while (table.__chunk) table.__chunk()
        }
      }

      // The worker holds every row, so the count and the jump targets come from it; marking
      // stays a DOM pass over the rows that are built, and a jump builds its own row.
      async function applySearch() {
        const prevRow = state.hitList[state.hitCur]
        clearHits()
        const q = state.search.trim()
        if (!q) {
          state.hitList = []
          state.hitCur = -1
          $('scount').hidden = true
          return
        }
        const answer = await api.plugin.request('diff.search', { gen: state.gen, q })
        if (q !== state.search.trim()) return
        if (answer.stale) return load()
        state.hitList = answer.hits || []
        state.hitCur = prevRow ? state.hitList.findIndex((hit) => hit.id === prevRow.id && hit.path === prevRow.path && hit.root === prevRow.root) : -1
        markBuilt(q.toLowerCase())
        const scount = $('scount')
        scount.hidden = false
        const total = answer.total || 0
        scount.textContent = !total ? L.searchNone : total > state.hitList.length ? state.hitList.length + '+' : total
      }

      /** Marks the matches in the rows already rendered (a shrunk or filtered view). */
      function markPanes(panes, q, budget) {
        let count = 0
        for (const pane of panes) {
          if (count >= budget) break
          // One string per pane, so a match may cross the token spans highlighting cut.
          const nodes = []
          const parts = []
          let total = 0
          const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT)
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            nodes.push({ node: n, start: total })
            parts.push(n.nodeValue)
            total += n.nodeValue.length
          }
          const low = parts.join('').toLowerCase()
          const spans = []
          let idx = low.indexOf(q)
          while (idx >= 0 && count < budget) {
            spans.push([idx, idx + q.length])
            count++
            idx = low.indexOf(q, idx + q.length)
          }
          if (spans.length) wrapMatches(nodes, spans)
        }
        return count
      }

      function markBuilt(q) {
        markPanes(document.querySelectorAll('#diff td.code'), q, 500)
      }

      async function gotoHit(step) {
        const hits = state.hitList
        if (!hits.length) return
        state.hitCur = (state.hitCur + step + hits.length) % hits.length
        const hit = hits[state.hitCur]
        const section = state.sections.get(FK.worktree(hit.root, hit.path))
        if (section) {
          if (section.classList.contains('collapsed')) setCollapsed(section, false, true)
          // The row may sit past the built slab; render slabs until it exists.
          const table = section.querySelector('table.split, table.inline')
          let row = section.querySelector('tr[data-row="' + hit.id + '"]')
          let guard = 0
          while (!row && table && table.__chunk && guard++ < 200) {
            table.__chunk()
            row = section.querySelector('tr[data-row="' + hit.id + '"]')
          }
          // Only the landing row needs its marks now: re-scanning every built cell per
          // keystroke is what the worker-side count was meant to spare.
          if (row) {
            markPanes(row.querySelectorAll('td.code'), state.search.trim().toLowerCase(), 20)
            const mark = row.querySelector('mark.hit')
            if (mark) mark.classList.add('cur')
            row.scrollIntoView({ block: 'center' })
          }
        }
        $('scount').textContent = (state.hitCur + 1) + '/' + (hits.length || 1)
      }

      async function loadFile(entry, key, index, token) {
        const section = $('file-' + index)
        if (!section) return
        const body = section.querySelector('.body')
        try {
          const answer = await api.plugin.request('diff.file', {
            gen: state.gen,
            root: entry.root,
            path: entry.file.path,
            ...(state.ws ? {} : { ws: false })
          })
          if (token !== state.token) return
          if (answer.stale) return load()
          state.loaded[key] = answer
          rerender(key)
        } catch (error) {
          if (token !== state.token) return
          if (!state.hist.has(key)) body.textContent = L.fileErr + localize(error && error.message ? error.message : String(error))
        }
      }

      // GitLens's file history: the commits that touched this file. The body swaps between
      // the working diff and the history view; a commit's diff renders under a suffixed key
      // so picks and anchors keep working without colliding with the worktree rows.
      function toggleHistory(entry, key, section, btn) {
        const body = section.querySelector('.body')
        if (state.hist.has(key)) {
          state.hist.delete(key)
          btn.classList.remove('on')
          // A pick made in a commit diff belongs to a view that is closing.
          for (const hk of [...state.sel.keys()]) if (hk === key || FK.base(hk) === key) state.sel.delete(hk)
          const answer = state.loaded[key]
          if (answer) fillBody(body, answer, key)
          else {
            // The worktree diff failed while the history view was open; queue it again,
            // or the file would sit on its loading note until the next full render.
            state.queue.push({ entry, index: Number(section.id.slice(5)), key })
            pump()
          }
          return
        }
        state.hist.set(key, { entry, list: null, commit: null })
        btn.classList.add('on')
        openHistory(key, section)
      }

      async function openHistory(key, section) {
        const st = state.hist.get(key)
        const body = section.querySelector('.body')
        if (!st || !body) return
        body.textContent = ''
        body.append(el('div', 'note', L.loadingFile))
        try {
          const res = await api.plugin.request('diff.history', {
            gen: state.gen,
            root: st.entry.root,
            path: st.entry.file.path
          })
          if (!state.hist.has(key)) return
          if (res.stale) return load()
          st.list = res.error ? [] : res.commits || []
          st.error = res.error
        } catch (error) {
          if (!state.hist.has(key)) return
          st.list = []
          st.error = error && error.message ? error.message : String(error)
        }
        // The blame tooltip can ask for one commit before the list ever opened.
        if (st.commit) return openCommit(key, section, st.commit)
        drawHistList(key, section)
      }

      // GitLens's blame -> commit: a click on the tooltip's hash opens that commit in the
      // file's history view, opening the history machinery itself if it was closed.
      function openBlameCommit(key, hash) {
        const section = state.sections.get(key)
        if (!section) return
        if (state.hist.has(key)) return openCommit(key, section, hash)
        const meta = state.meta.get(key)
        if (!meta) return
        state.hist.set(key, {
          entry: { repo: meta.repo, root: meta.root, file: { path: meta.path } },
          list: null,
          commit: hash
        })
        const btn = section.querySelector('.histbtn')
        if (btn) btn.classList.add('on')
        openHistory(key, section) // loads the list, then lands on the commit
      }

      function drawHistList(key, section) {
        const st = state.hist.get(key)
        const body = section.querySelector('.body')
        if (!st || !body) return
        st.commit = null
        body.textContent = ''
        if (!st.list.length) return body.append(el('div', 'note', localize(st.error || 'no_history')))
        const list = el('div', 'histlist')
        for (const c of st.list) {
          const item = el('button', 'hitem')
          item.type = 'button'
          item.append(
            el('span', 'hhash', c.h.slice(0, 7)),
            el('span', 'hwho', c.a),
            el('span', 'hwhen', L.rel(Math.max(0, (Date.now() / 1000 - c.t) | 0))),
            el('span', 'hsum', c.s)
          )
          item.onclick = () => openCommit(key, section, c.h)
          list.append(item)
        }
        body.append(list)
        // The rows the search had marked are gone with the worktree view; say so honestly.
        scheduleSearch()
      }

      async function openCommit(key, section, hash) {
        const st = state.hist.get(key)
        const body = section.querySelector('.body')
        if (!st || !body) return
        st.commit = hash
        const hkey = FK.commit(key, hash)
        body.textContent = ''
        let answer = state.loaded[hkey]
        if (!answer) {
          body.append(el('div', 'note', L.loadingFile))
          try {
            answer = await api.plugin.request('diff.commit', {
              gen: state.gen,
              root: st.entry.root,
              path: st.entry.file.path,
              hash
            })
            if (answer.stale) {
              state.hist.delete(key)
              return load()
            }
            state.loaded[hkey] = answer
          } catch (error) {
            state.hist.delete(key)
            const btn = section.querySelector('.histbtn')
            if (btn) btn.classList.remove('on')
            return body.append(el('div', 'note', L.fileErr + localize(error && error.message ? error.message : String(error))))
          }
        }
        if (state.hist.get(key)?.commit !== hash) return // closed or switched while loading
        // Picks in a commit diff go to the chat the same way; the meta is the file's own plus
        // the commit, so the block the agent gets names what it came from.
        const base = state.meta.get(key)
        state.meta.set(hkey, base ? { ...base, hash } : { path: st.entry.file.path, hash })
        drawCommit(key, section, hash, answer)
      }

      function drawCommit(key, section, hash, answer) {
        const body = section.querySelector('.body')
        const hkey = FK.commit(key, hash)
        body.textContent = ''
        const back = el('button', 'chip', '\u2190 ' + L.histBack)
        back.type = 'button'
        back.onclick = () => drawHistList(key, section)
        const bar = el('div', 'histbar')
        bar.append(back, el('span', 'hsum', answer.error ? localize(answer.error) : hash.slice(0, 7)))
        body.append(bar)
        if (!answer.error && answer.file) {
          body.append(diffTable(answer.file, hkey))
          if (answer.truncated) body.append(el('div', 'note', cutNote(answer)))
        }
        // The search's marks died with the worktree rows it had marked.
        scheduleSearch()
      }

      // GitLens's stashes: every stash of the chosen repositories, newest first. A stash's
      // file opens as a two-sided diff against the stash's base, under a '\u0001'-suffixed
      // key so picks, anchors, and blame stay honest about where the lines came from.
      async function renderStashes(repos) {
        const diffBox = $('diff')
        const filesBox = $('files')
        filesBox.hidden = true
        $('treebtn').hidden = true
        $('filter').hidden = true
        $('fold-toggle').hidden = true
        renderStatusChips(new Map())
        $('summary-text').textContent = ''
        const shown = repos.filter((r) => state.repo === 'all' || r.name === state.repo)
        const box = el('div', 'stashes')
        diffBox.append(box)
        box.append(renderLoading(L.stashTitle, L.loadingFile))
        const groups = await Promise.all(shown.map(async (repo) => {
          const cacheKey = state.gen + '\u0000' + repo.path
          let answer = state.stashCache.get(cacheKey)
          if (!answer) {
            try {
              answer = await api.plugin.request('diff.stashes', { gen: state.gen, root: repo.path })
              if (answer.stale) {
                load()
                return null
              }
              state.stashCache.set(cacheKey, answer)
            } catch (error) {
              answer = { error: error && error.message ? error.message : String(error) }
            }
          }
          return { repo, answer }
        }))
        if (!state.stashView) return
        box.textContent = ''
        let total = 0
        for (const { repo, answer } of groups) {
          if (!answer) continue
          if (answer.error) {
            box.append(el('div', 'note', localize(answer.error)))
            continue
          }
          const stashes = answer.stashes || []
          total += stashes.length
          for (const stash of stashes) {
            const card = el('div', 'stash')
            const bar = el('div', 'histbar')
            if (shown.length > 1) bar.append(el('span', 'hwho', repo.name))
            bar.append(
              el('span', 'hsum', stash.message),
              el('span', 'hwhen', L.rel(Math.max(0, (Date.now() / 1000 - stash.when) | 0)))
            )
            card.append(bar)
            const list = el('div', 'histlist')
            for (const file of stash.files) {
              const item = el('button', 'hitem')
              item.type = 'button'
              item.append(
                el('span', 'badge st-' + file.status, file.status),
                el('span', 'hsum', file.path),
                el('span', 'hwhen', '+' + file.additions + ' \u2212' + file.deletions)
              )
              item.onclick = () => openStashFile(repo, stash, file, card, list)
              list.append(item)
            }
            card.append(list)
            box.append(card)
          }
        }
        if (!total) box.append(renderEmpty(L.stashNone, L.stashNoneDetail))
        $('summary-text').textContent = ZH ? total + ' 个 Stash' : total + (total === 1 ? ' stash' : ' stashes')
        scheduleSearch()
      }

      // A stash file's diff replaces its stash's file list until Back; the answers are cached
      // under the suffixed key, so walking back and forth costs nothing.
      async function openStashFile(repo, stash, file, card, list) {
        list.hidden = true
        const pane = el('div', 'stashtail')
        card.append(pane)
        const skey = FK.stash(repo.path, stash.ref, file.path)
        let answer = state.loaded[skey]
        pane.append(el('div', 'note', L.loadingFile))
        try {
          if (!answer) {
            answer = await api.plugin.request('diff.stash', { gen: state.gen, root: repo.path, path: file.path, ref: stash.ref })
            if (answer.stale) return load()
            state.loaded[skey] = answer
          }
        } catch (error) {
          pane.textContent = ''
          pane.append(el('div', 'note', L.fileErr + localize(error && error.message ? error.message : String(error))))
        }
        pane.textContent = ''
        const back = el('button', 'chip', '\u2190 ' + L.stashBack)
        back.type = 'button'
        back.onclick = () => {
          pane.remove()
          list.hidden = false
          scheduleSearch()
        }
        const bar = el('div', 'histbar')
        bar.append(back, el('span', 'hwho', stash.ref), el('span', 'hsum', file.path))
        pane.append(bar)
        if (answer.error) pane.append(el('div', 'note', localize(answer.error)))
        else if (answer.file) {
          state.meta.set(skey, { repo: repo.name, root: repo.path, path: file.path, stash: stash.ref })
          pane.append(diffTable(answer.file, skey))
          if (answer.truncated) pane.append(el('div', 'note', cutNote(answer)))
        }
        scheduleSearch()
      }

      function pump() {
        const token = state.token
        // A search wants every file's rows, so it loads wider than the idle two-at-a-time.
        const width = state.search.trim() ? 6 : 2
        while (state.inflight < width && state.queue.length) {
          const job = state.queue.shift()
          state.inflight++
          loadFile(job.entry, job.key, job.index, token).finally(() => {
            // A reload already reset the counters; a stale job must not decrement the new ones.
            if (token !== state.token) return
            state.inflight--
            // The queue drained: the page is fully built, so the exact scroll restore can
            // land on it now (slabs covering the target were flushed as each file filled).
            if (!state.queue.length && !state.inflight) {
              const target = state.scrollTarget
              state.scrollTarget = null
              if (target != null && document.scrollingElement) document.scrollingElement.scrollTop = target
            }
            pump()
          })
        }
      }

      function renderEmpty(title, detail) {
        const box = el('div', 'empty')
        box.append(el('b', null, title), el('span', null, detail))
        return box
      }

      function renderLoading(title, detail) {
        const box = el('div', 'empty loading')
        const hero = el('span', 'hero')
        hero.append(el('i'), el('i'), el('i'))
        box.append(hero, el('b', null, title), el('span', null, detail))
        return box
      }

      function render() {
        const data = state.data
        state.token++
        state.queue = []
        state.inflight = 0
        state.sections = new Map()
        // A view rebuild has no scroll target to honor: only load() re-arms one.
        state.scrollTarget = null
        // Rebuilt sections lose their history bodies; the views themselves are transient.
        state.hist.clear()
        $('wsname').textContent = data && data.workspace ? data.workspace.name : L.noWorkspace
        const branch = data && data.workspace ? data.workspace.branch || '' : ''
        $('branch-name').textContent = branch
        $('branch').hidden = !branch
        $('branch').title = branch ? (ZH ? '当前分支：' + branch : 'Current branch: ' + branch) : ''

        const reposBox = $('repos')
        const filesBox = $('files')
        const diffBox = $('diff')
        reposBox.textContent = ''
        filesBox.textContent = ''
        diffBox.textContent = ''
        $('filter').hidden = true
        $('fold-toggle').hidden = true
        $('stashbtn').hidden = true
        $('treebtn').hidden = true
        $('files').hidden = true

        if (state.error) {
          $('summary-text').textContent = ''
          diffBox.append(renderEmpty(L.readFailed, localize(state.error)))
          return
        }
        if (!data) {
          $('summary-text').textContent = ''
          if (state.pendingName) {
            $('wsname').textContent = state.pendingName
            diffBox.append(renderLoading(L.switching, L.readingIn(state.pendingName)))
          } else {
            diffBox.append(renderLoading(L.reading, L.readingDetail))
          }
          return
        }
        if (!data.workspace) {
          $('summary-text').textContent = ''
          diffBox.append(renderEmpty(L.noWorkspace, L.noWorkspaceDetail))
          return
        }

        const repos = data.repos || []
        if (repos.length > 1) {
          for (const name of ['all', ...repos.map((r) => r.name)]) {
            const chip = el('button', 'chip' + (state.repo === name ? ' on' : ''), name === 'all' ? L.allRepos : name)
            chip.onclick = () => {
              state.repo = name
              render()
            }
            reposBox.append(chip)
          }
        } else {
          state.repo = 'all'
        }

        $('stashbtn').hidden = false
        if (state.stashView) return renderStashes(repos)

        // A read file that changed since is not read any more; a stamp whose file left the diff goes.
        const live = new Map(allFiles().map((entry) => [fileKey(entry), viewedStamp(entry)]))
        let pruned = false
        for (const [key, stamp] of state.viewed) {
          if (live.get(key) !== stamp) {
            state.viewed.delete(key)
            pruned = true
          }
        }
        if (pruned) saveViewed()
        if (state.status && !allFiles().some((entry) => entry.file.status === state.status)) state.status = ''

        const inRepo = allFiles().filter((entry) => state.repo === 'all' || entry.repo === state.repo)
        const counts = new Map()
        for (const entry of inRepo) counts.set(entry.file.status, (counts.get(entry.file.status) || 0) + 1)
        // A status picked under another repository chip is not here: drop it, or the list
        // would show "no match" with no chip left to clear the filter.
        if (state.status && !counts.has(state.status)) state.status = ''
        renderStatusChips(counts)
        const query = state.query.trim().toLowerCase()
        const kinded = state.status ? inRepo.filter((entry) => entry.file.status === state.status) : inRepo
        const files = query ? kinded.filter((entry) => (entry.repo + '/' + entry.file.path).toLowerCase().includes(query)) : kinded
        const multi = repos.length > 1
        state.filterArgs = { inRepo, multi }
        showSummary(files, inRepo)
        $('nomatch').hidden = true

        if (!repos.length) {
          diffBox.append(renderEmpty(L.noRepo, L.noRepoDetail))
          return
        }
        if (!inRepo.length) {
          diffBox.append(renderEmpty(L.clean, L.cleanDetail))
          return
        }

        $('filter').hidden = inRepo.length < 5
        if (!files.length) {
          diffBox.append(renderEmpty(L.noMatch, L.noMatchDetail))
          return
        }

        $('fold-toggle').hidden = files.length < 2

        // One file needs no table of contents: the section header already shows it.
        filesBox.hidden = files.length < 2
        $('treebtn').hidden = !files.length
        $('treebtn').disabled = files.length < 2

        const keys = new Set()
        files.forEach((entry, index) => {
          const key = fileKey(entry)
          keys.add(key)
          diffBox.append(fileSection(entry, index, multi))
          if (!state.loaded[key]) state.queue.push({ entry, index, key })
        })
        // A repository that failed or lost files to a cap says so: silence would read as "clean".
        for (const repo of repos) {
          if (state.repo !== 'all' && repo.name !== state.repo) continue
          if (repo.error) diffBox.append(el('div', 'note', L.fileErr + repo.error))
          else if (repo.truncated) diffBox.append(el('div', 'note', L.truncated))
        }
        renderList(files, multi)
        // Files that left the diff must not stay in the collapsed set.
        for (const key of state.collapsed) if (!keys.has(key)) state.collapsed.delete(key)
        // Only now do the sections exist, so this is the first honest read of their state.
        updateFoldToggle()
        pump()
        if (state.active) markActive(state.active)
        scheduleSearch()
      }

      /** "12 个文件有变更 · +34 −5", and while narrowing, how many of all changed files show. */
      function showSummary(files, inRepo) {
        const adds = files.reduce((n, f) => n + f.file.additions, 0)
        const dels = files.reduce((n, f) => n + f.file.deletions, 0)
        $('summary-text').textContent = summaryText(files.length, inRepo.length, adds, dels, {
          one: L.oneFile,
          many: L.files,
          ofAll: L.ofTotal
        })
      }

      // Narrowing is not a rebuild: a keystroke hides sections, so expanded gaps, loaded
      // files and the scroll position all survive. Any structural change goes through render().
      function applyFilter() {
        const args = state.filterArgs
        if (!args) return render()
        const query = state.query.trim().toLowerCase()
        const kinded = state.status ? args.inRepo.filter((e) => e.file.status === state.status) : args.inRepo
        const files = query ? kinded.filter((e) => (e.repo + '/' + e.file.path).toLowerCase().includes(query)) : kinded
        const keep = new Set(files.map(fileKey))
        for (const [key, section] of state.sections) section.style.display = keep.has(key) ? '' : 'none'
        showSummary(files, args.inRepo)
        $('fold-toggle').hidden = files.length < 2
        $('files').hidden = files.length < 2
        $('treebtn').hidden = !files.length
        $('treebtn').disabled = files.length < 2
        renderList(files, args.multi)
        const empty = $('nomatch')
        empty.textContent = ''
        if (files.length) empty.hidden = true
        else {
          empty.append(renderEmpty(L.noMatch, L.noMatchDetail))
          empty.hidden = false
        }
      }

      // One button per change kind present, with its count; clicking one narrows the list.
      function renderStatusChips(counts) {
        const box = $('statuschips')
        box.textContent = ''
        if (counts.size < 2) return
        for (const status of [...counts.keys()].sort()) {
          const chip = el('button', 'schip st-' + status + (state.status === status ? ' on' : ''), status + ' ' + counts.get(status))
          chip.type = 'button'
          chip.setAttribute('aria-pressed', String(state.status === status))
          chip.onclick = () => {
            state.status = state.status === status ? '' : status
            render()
          }
          box.append(chip)
        }
      }

      // The table of contents: a flat list by default, GitLens's folder tree when toggled.
      function renderList(files, multi) {
        state.listArgs = { files, multi }
        const box = $('files')
        box.textContent = ''
        if (!state.tree) {
          files.forEach((entry, index) => box.append(flatRow(entry, index, multi, 0, false)))
        } else {
          const roots = new Map()
          files.forEach((entry, index) => {
            const parts = (multi ? entry.repo + '/' + entry.file.path : entry.file.path).split('/')
            const name = parts.pop()
            let level = roots
            let prefix = ''
            for (const part of parts) {
              prefix = prefix ? prefix + '/' + part : part
              if (!level.has(part)) level.set(part, { dir: true, name: part, key: prefix, children: new Map() })
              level = level.get(part).children
            }
            level.set(name, { file: true, entry, index })
          })
          // A folder that no longer holds a change must not keep its fold key for good.
          const known = new Set()
          const markKeys = (nodes) => {
            for (const node of nodes.values()) {
              if (!node.dir) continue
              known.add(node.key)
              markKeys(node.children)
            }
          }
          markKeys(roots)
          let dropped = false
          for (const key of state.treeFold) {
            if (known.has(key)) continue
            state.treeFold.delete(key)
            dropped = true
          }
          if (dropped) saveTreeFold()
          const walk = (nodes, depth) => {
            const dirs = [...nodes.values()].filter((n) => n.dir).sort((a, b) => a.name.localeCompare(b.name))
            const leafs = [...nodes.values()].filter((n) => n.file).sort((a, b) => a.entry.file.path.localeCompare(b.entry.file.path))
            for (const node of dirs) {
              const closed = state.treeFold.has(node.key)
              box.append(folderRow(node, depth, closed))
              if (!closed) walk(node.children, depth + 1)
            }
            for (const node of leafs) box.append(flatRow(node.entry, node.index, multi, depth, true))
          }
          walk(roots, 0)
        }
        // The list is brand new: put the reader's place back on it.
        if (state.active) markActive(state.active)
      }
      function readTreeFold() {
        try {
          const raw = JSON.parse(localStorage.getItem('wd-treefold') || '[]')
          return new Set(Array.isArray(raw) ? raw.filter((key) => typeof key === 'string') : [])
        } catch (error) {
          return new Set()
        }
      }

      function saveTreeFold() {
        localStorage.setItem('wd-treefold', JSON.stringify([...state.treeFold]))
      }

      /** A folder row states what is inside it: files, and the change they add up to. */
      function folderTotals(node) {
        let files = 0
        let adds = 0
        let dels = 0
        for (const child of node.children.values()) {
          if (child.dir) {
            const inside = folderTotals(child)
            files += inside.files
            adds += inside.adds
            dels += inside.dels
          } else {
            files++
            adds += child.entry.file.additions
            dels += child.entry.file.deletions
          }
        }
        return { files, adds, dels }
      }

      function folderIcon() {
        const span = el('span', 'fic')
        span.innerHTML = '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2 4.5V6H5.58579C5.71839 6 5.84557 5.94732 5.93934 5.85355L7.29289 4.5L5.93934 3.14645C5.84557 3.05268 5.71839 3 5.58579 3H3.5C2.67157 3 2 3.67157 2 4.5ZM1 4.5C1 3.11929 2.11929 2 3.5 2H5.58579C5.98361 2 6.36514 2.15804 6.64645 2.43934L8.20711 4H12.5C13.8807 4 15 5.11929 15 6.5V11.5C15 12.8807 13.8807 14 12.5 14H3.5C2.11929 14 1 12.8807 1 11.5V4.5ZM2 7V11.5C2 12.3284 2.67157 13 3.5 13H12.5C13.3284 13 14 12.3284 14 11.5V6.5C14 5.67157 13.3284 5 12.5 5H8.20711L6.64645 6.56066C6.36514 6.84197 5.98361 7 5.58579 7H2Z"/></svg>'
        return span
      }

      function folderRow(node, depth, closed) {
        const row = el('button', 'fgroup' + (closed ? ' closed' : ''))
        row.type = 'button'
        row.style.paddingLeft = 8 + depth * 14 + 'px'
        row.setAttribute('aria-expanded', String(!closed))
        const chev = el('span', 'chev')
        chev.innerHTML = '<svg class="codicon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3.14598 5.85423L7.64598 10.3542C7.84098 10.5492 8.15798 10.5492 8.35298 10.3542L12.853 5.85423C13.048 5.65923 13.048 5.34223 12.853 5.14723C12.658 4.95223 12.341 4.95223 12.146 5.14723L7.99998 9.29323L3.85398 5.14723C3.65898 4.95223 3.34198 4.95223 3.14698 5.14723C2.95198 5.34223 2.95098 5.65423 3.14598 5.85423Z"/></svg>'
        const totals = folderTotals(node)
        row.append(
          chev,
          folderIcon(),
          el('span', 'gname', node.name),
          el('span', 'gcount', String(totals.files)),
          el('span', 'coarse add-count', '+' + totals.adds),
          el('span', 'coarse del-count', '−' + totals.dels)
        )
        row.title = L.treeFoldTip
        row.onclick = (event) => {
          // Shift takes the whole branch with it: one click closes every folder inside.
          const keys = []
          const collect = (at) => {
            if (!at.dir) return
            keys.push(at.key)
            for (const child of at.children.values()) collect(child)
          }
          if (event.shiftKey) collect(node)
          else keys.push(node.key)
          for (const key of keys) closed ? state.treeFold.delete(key) : state.treeFold.add(key)
          saveTreeFold()
          if (state.listArgs) renderList(state.listArgs.files, state.listArgs.multi)
        }
        return row
      }

      function flatRow(entry, index, multi, depth, tree) {
        const row = el('button', 'frow')
        row.dataset.key = fileKey(entry)
        if (isViewed(entry)) row.classList.add('seen')
        if (depth) row.style.paddingLeft = 8 + depth * 14 + 'px'
        row.title = multi ? entry.repo + '/' + entry.file.path : entry.file.path
        const label = tree ? entry.file.path.split('/').pop() : multi ? entry.repo + '/' + entry.file.path : entry.file.path
        row.append(el('span', 'badge st-' + entry.file.status, entry.file.status), el('span', 'label', label))
        // A binary file has no line counts: "+0 −0" would read as "nothing changed".
        if (entry.file.binary) row.append(el('span', 'bintag', L.binaryTag))
        else
          row.append(
            el('span', 'coarse add-count', '+' + entry.file.additions),
            el('span', 'coarse del-count', '−' + entry.file.deletions)
          )
        row.onclick = () => {
          const target = sectionOf(entry)
          if (!target) return
          // A row for a folded file opens it: scrolling to a closed section shows no code.
          if (target.classList.contains('collapsed')) setCollapsed(target, false, true)
          target.scrollIntoView({ block: 'start' })
          markActive(row.dataset.key)
        }
        return row
      }

      // Rows and sections meet on the file key, never on a position: filtering rebuilds the
      // list with new positions while the sections keep the ones they were built with.
      function sectionOf(entry) {
        return state.sections.get(fileKey(entry)) || null
      }

      function markActive(key) {
        state.active = key
        document.querySelectorAll('.frow').forEach((row) => row.classList.toggle('on', row.dataset.key === key))
      }

      // Highlight the file the reader is actually looking at.
      function updateActive() {
        let active = null
        for (const [key, section] of state.sections) {
          // A hidden section sits at the top of the box: it must not win the race.
          if (section.style.display === 'none') continue
          if (section.getBoundingClientRect().top - 48 <= 0) active = key
        }
        if (active == null && state.sections.size) active = state.sections.keys().next().value
        if (active !== state.active) markActive(active)
      }

      async function load() {
        const seq = ++state.loadSeq
        state.loading = true
        $('refresh').classList.add('spin')
        try {
          const data = await api.plugin.request('diff.load')
          // A workspace switch started a newer load; its answer wins.
          if (seq !== state.loadSeq) return
          state.data = data
          state.pendingName = ''
          state.gen = data.gen || 0
          state.stashCache.clear()
          state.error = data && data.error ? data.error : null
        } catch (error) {
          if (seq !== state.loadSeq) return
          state.data = null
          state.error = error && error.message ? error.message : String(error)
        }
        state.loading = false
        $('refresh').classList.remove('spin')
        // A watcher push often lands a snapshot identical to the one on screen (an unrelated
        // save, or a change that the repo filter hides). Re-rendering for it would throw away
        // expanded context, picks and scroll position for nothing.
        const stamp = JSON.stringify(state.data)
        if (stamp === state.stamp) return
        state.stamp = stamp
        // A reload can move or drop any row, so the picks and the rows on screen cannot outlive it.
        state.sel.clear()
        state.anchor = null
        state.loaded = {}
        state.rows.clear()
        state.hist.clear()
        // The picks died with the rows: the bar must not outlive the selection it counts.
        // A fresh snapshot is also the moment a no-terminal verdict can be stale: the chat
        // the focus moved to may have a terminal agent to type into after all.
        state.noTerminal = false
        syncSel('')
        const scroll = document.scrollingElement ? document.scrollingElement.scrollTop : 0
        render()
        // Set after render(): render() clears the target, and the async fillBodies that
        // follow will flush the slabs covering it.
        state.scrollTarget = scroll
        if (document.scrollingElement) document.scrollingElement.scrollTop = scroll
      }

      // Wide lines now wrap, so the per-side scroll sync is gone with the scrollbars.

      if (state.ws) $('wsbtn').classList.add('on')
      if (state.words) $('wordsbtn').classList.add('on')
      $('refresh').onclick = () => load()
      $('wordsbtn').onclick = () => {
        state.words = !state.words
        localStorage.setItem('wd-words', state.words ? '1' : '0')
        $('wordsbtn').classList.toggle('on', state.words)
        for (const key of Object.keys(state.loaded)) rerender(key)
      }
      $('wsbtn').onclick = async () => {
        state.ws = !state.ws
        localStorage.setItem('wd-ws', state.ws ? '1' : '0')
        $('wsbtn').classList.toggle('on', state.ws)
        // Rows move under a different whitespace rule; picks cannot survive it.
        state.sel.clear()
        state.anchor = null
        syncSel('')
        // Re-read only what is on screen; the file list itself is whitespace-insensitive.
        for (const key of Object.keys(state.loaded)) {
          // A commit or stash view is keyed by suffix; its rows are not the worktree's, so
          // a whitespace toggle must not overwrite them with worktree answers.
          if (FK.other(key)) continue
          const section = state.sections.get(key)
          const body = section ? section.querySelector('.body') : null
          if (!body) {
            // The filter hid this file: its cached rows parse under the old whitespace rule.
            // Drop them, so render() queues a fresh fetch when the file comes back in sight.
            delete state.loaded[key]
            continue
          }
          const meta = state.meta.get(key)
          try {
            const answer = await api.plugin.request('diff.file', {
              gen: state.gen,
              root: meta.root,
              path: meta.path,
              ...(state.ws ? {} : { ws: false })
            })
            if (answer.stale) return load()
            state.loaded[key] = answer
            rerender(key)
          } catch {
            // leave the previous rows
          }
        }
      }

      function setSplit(split) {
        state.split = split
        $('mode-split').classList.toggle('on', split)
        $('mode-inline').classList.toggle('on', !split)
        $('mode-split').setAttribute('aria-pressed', String(split))
        $('mode-inline').setAttribute('aria-pressed', String(!split))
        $('swap').hidden = !split
        for (const key of Object.keys(state.loaded)) rerender(key)
        updateActive()
      }

      // GitLens's blame hover: hold the pointer over a row, see who last touched the line.
      // Delegated on #diff so re-renders need no rewiring; the worker caches per line.
      const blameBox = $('blame')
      let blameTimer = 0
      let blamePend = null
      function hideBlame() {
        clearTimeout(blameTimer)
        blamePend = null
        blameBox.hidden = true
      }
      // One pending hover per row *and* side: crossing a split row re-anchors the tooltip.
      function showBlame(pend, tr, key, row, side) {
        if (FK.other(key)) return // a commit-diff row's numbers are not the worktree's
        const line = (side === 'old' ? row.left ?? row.right : row.right ?? row.left)?.n
        const meta = state.meta.get(key)
        if (!line || !meta) return
        api.plugin
          .request('diff.blame', { gen: state.gen, root: meta.root, path: meta.path, side, line })
          .then((info) => {
            if (blamePend !== pend || info.error || info.stale || !info.author) return
            blameBox.textContent = ''
            const rel = info.when ? ' \u00b7 ' + L.rel(Math.max(0, (Date.now() / 1000 - info.when) | 0)) : ''
            blameBox.append(el('b', null, (info.uncommitted ? L.uncommitted : info.author) + rel))
            if (info.summary) blameBox.append(el('span', 'summary', info.summary))
            if (info.hash && !info.uncommitted) {
              const code = el('code', null, info.hash)
              code.title = L.blameOpen
              code.onclick = () => {
                hideBlame()
                openBlameCommit(key, info.hash)
              }
              blameBox.append(code)
            }
            blameBox.hidden = false
            // Under the hovered cell, not always at the row's left edge: in split view a
            // right-column hover keeps its tooltip on the right. Flips above when no room.
            const cell = state.split
              ? tr.cells[Number(side === 'old' ? tr.dataset.oldCell : tr.dataset.newCell)] || tr
              : tr.cells[tr.cells.length - 1] || tr
            const rect = cell.getBoundingClientRect()
            const w = blameBox.offsetWidth
            const h = blameBox.offsetHeight
            const left = Math.max(8, Math.min(rect.left, window.innerWidth - w - 8))
            const below = rect.bottom + h + 8 <= window.innerHeight
            blameBox.style.left = left + 'px'
            blameBox.style.top = (below ? rect.bottom + 4 : Math.max(8, rect.top - h - 4)) + 'px'
          })
          .catch(() => {})
      }
      $('diff').addEventListener('mouseover', (event) => {
        const tr = event.target.closest('tr[data-row]')
        const row = tr ? state.rows.get(tr.dataset.key)?.get(tr.dataset.row) : null
        const cls = event.target.closest('td')?.className || ''
        const side = row ? (/\bright\b|\badd\b/.test(cls) ? 'new' : /\bleft\b|\bdel\b/.test(cls) ? 'old' : row.right ? 'new' : 'old') : ''
        const pend = row ? tr.dataset.key + '\u0000' + tr.dataset.row + '\u0000' + side : ''
        // Same row and side: leave the visible tooltip alone (no flicker on every child node).
        if (blamePend === pend && pend) return
        clearTimeout(blameTimer)
        blameBox.hidden = true
        blamePend = pend
        if (pend) blameTimer = setTimeout(() => showBlame(pend, tr, tr.dataset.key, row, side), 350)
      })
      $('diff').addEventListener('mouseout', (event) => {
        const tr = event.target.closest('tr[data-row]')
        if (!tr) return
        // Crossing cells inside the row (or onto the tooltip) is not leaving the row.
        if (tr.contains(event.relatedTarget) || blameBox.contains(event.relatedTarget)) return
        hideBlame()
      })
      blameBox.addEventListener('mouseleave', hideBlame)
      document.addEventListener('scroll', hideBlame, true)

      function selectedCount() {
        let total = 0
        for (const ids of state.sel.values()) total += ids.size
        return total
      }

      // Rows of a worktree view that a revert can touch: a commit or stash row is numbered
      // for its own diff, and a context row has nothing to undo.
      function revertableIds(key) {
        if (state.stashView || FK.other(key)) return []
        const rows = state.rows.get(key) || new Map()
        const out = []
        for (const id of picked(key)) {
          const row = rows.get(id)
          if (row && (row.right?.kind === 'add' || row.left?.kind === 'del')) out.push(id)
        }
        return out
      }

      function resetRevertArm() {
        clearTimeout(state.revertTimer)
        state.revertArm = 0
        $('sel-revert').textContent = L.revert
      }

      // The bar outlives the picks for a few seconds after a write, so Undo stays reachable.
      function offerUndo() {
        state.undoReady = Date.now()
        clearTimeout(state.undoTimer)
        state.undoTimer = setTimeout(() => {
          state.undoReady = 0
          syncSel('')
        }, 30000)
      }

      function syncSel(note) {
        for (const tr of document.querySelectorAll('tr[data-row]')) {
          tr.classList.toggle('sel', picked(tr.dataset.key).has(tr.dataset.row))
        }
        const count = selectedCount()
        // After a write the picks are gone but the undo has to stay one click away, so the
        // bar survives on its own for a while and hides the buttons that need a selection.
        const solo = count === 0 && state.undoReady > 0
        let revertable = 0
        for (const key of state.sel.keys()) revertable += revertableIds(key).length
        $('selbar').hidden = count === 0 && !solo
        $('sel-revert').hidden = revertable === 0
        $('sel-undo').hidden = state.undoReady === 0
        $('sel-chat').hidden = state.noTerminal || solo
        $('sel-copy').hidden = solo
        $('sel-clear').hidden = solo
        $('sel-drag').hidden = solo
        $('selcount').textContent = solo ? L.writeDone : count + (count === 1 ? L.line : L.lines)
        if (revertable === 0) resetRevertArm()
        // In a chat without a terminal the add-to-chat button only copies; the drag handle
        // and the copy button cover that, so the prefetch hides it (sticky for the session).
        // A transient note wins; with none, the bar explains the pick gesture.
        $('selnote').textContent = note || (solo ? '' : L.pickHint)
        // Dragstart cannot await the worker, so the block is prefetched once the picks settle.
        if (state.blockTimer) clearTimeout(state.blockTimer)
        state.selBlock = ''
        if (count > 0) {
          state.blockTimer = setTimeout(async () => {
            try {
              const answer = await ask({ draft: true })
              if (!answer.error && answer.text) state.selBlock = answer.text
              if (answer.canType === false) {
                state.noTerminal = true
                $('sel-chat').hidden = true
              }
            } catch {
              /* The drag handle then falls back to the rows in the document. */
            }
          }, 250)
        }
      }

      function rowIdsFor(key) {
        return [...document.querySelectorAll('tr[data-row]')].filter((tr) => tr.dataset.key === key).map((tr) => tr.dataset.row)
      }

      function toggleRow(key, id) {
        const ids = picked(key)
        if (ids.has(id)) {
          ids.delete(id)
          state.anchor = null
        } else {
          ids.add(id)
          state.anchor = { key, id }
        }
        syncSel('')
      }

      // Picking needs Cmd (macOS) or Ctrl (Windows/Linux) held: press on a row, sweep
      // across rows, release. Without the key the press belongs to the browser, so code
      // can be selected and copied as usual.
      $('diff').addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !(event.metaKey || event.ctrlKey)) return
        const tr = event.target.closest('tr[data-row]')
        if (!tr) return
        event.preventDefault()
        state.swept = false
        state.drag = { key: tr.dataset.key, anchor: tr.dataset.row, last: [] }
      })
      $('diff').addEventListener('mouseover', (event) => {
        if (!state.drag) return
        const tr = event.target.closest('tr[data-row]')
        if (!tr || tr.dataset.key !== state.drag.key) return
        const ids = rowIdsFor(state.drag.key)
        const from = ids.indexOf(state.drag.anchor)
        const to = ids.indexOf(tr.dataset.row)
        if (from < 0 || to < 0) return
        const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1)
        const pick = picked(state.drag.key)
        for (const id of state.drag.last) if (!range.includes(id)) pick.delete(id)
        for (const id of range) pick.add(id)
        state.drag.last = range
        state.swept = range.length > 1
        syncSel('')
      })
      window.addEventListener('mouseup', () => {
        const drag = state.drag
        state.drag = null
        if (drag && drag.last.length) state.anchor = { key: drag.key, id: drag.anchor }
      })
      $('diff').addEventListener('click', (event) => {
        const tr = event.target.closest('tr[data-row]')
        if (!tr) return
        // A sweep just ended on this row; the mouseup path already owns the selection.
        if (state.swept) {
          state.swept = false
          return
        }
        if (!(event.metaKey || event.ctrlKey)) return
        toggleRow(tr.dataset.key, tr.dataset.row)
      })

      function selectionFiles() {
        const files = []
        for (const [key, ids] of state.sel) {
          if (!ids.size) continue
          const rows = state.rows.get(key) || new Map()
          const meta = state.meta.get(key) || { path: key }
          files.push({
            repo: meta.repo,
            path: meta.path,
            ...(meta.hash ? { hash: meta.hash } : {}),
            rows: [...rows.entries()].filter(([id]) => ids.has(id)).map(([, row]) => row)
          })
        }
        return files
      }

      async function copyText(text) {
        try {
          await navigator.clipboard.writeText(text)
          return true
        } catch (error) {
          // Orca's frames often refuse clipboard writes; the deprecated path sometimes still works.
          try {
            const box = document.createElement('textarea')
            box.value = text
            box.style.cssText = 'position:fixed;left:-9999px;top:0'
            document.body.appendChild(box)
            box.select()
            const done = document.execCommand('copy')
            box.remove()
            return done
          } catch (fallbackError) {
            return false
          }
        }
      }

      function ask(extra) {
        return api.plugin.request('diff.selection', { files: selectionFiles(), ...(extra || {}) })
      }

      $('sel-chat').onclick = async () => {
        const answer = await ask()
        if (answer.sent) return syncSel(L.pasted(answer.agent))
        // A stale pick or a block too big: say why instead of pretending something was copied.
        if (answer.error) return syncSel(localize(answer.error))
        // Chats without a terminal cannot be typed into; the worker put the block on the
        // system clipboard (pbcopy), so it is one paste away from the chat input.
        if (answer.copied) return syncSel(localize('no_agent_terminal'))
        const copied = await copyText(answer.text || '')
        syncSel(copied ? L.copied : L.copyBlocked)
      }

      $('sel-copy').onclick = async () => {
        const answer = await ask({ copy: true })
        if (answer.copied) return syncSel(L.copiedShort)
        if (answer.error) return syncSel(localize(answer.error))
        const copied = await copyText(answer.text || '')
        syncSel(copied ? L.copiedShort : L.copyBlocked)
      }

      // VS Code's `Revert Selected Ranges`, on the rows the picker already has: the first
      // click arms, the second writes, because a write on one click is a trap.
      $('sel-revert').onclick = async () => {
        if (!state.revertArm) {
          state.revertArm = Date.now()
          $('sel-revert').textContent = L.revertArm(selectedCount())
          clearTimeout(state.revertTimer)
          state.revertTimer = setTimeout(resetRevertArm, 4000)
          return
        }
        resetRevertArm()
        let removed = 0
        let restored = 0
        for (const [key, ids] of [...state.sel]) {
          const meta = state.meta.get(key)
          const picked2 = revertableIds(key)
          if (!meta || !ids.size || !picked2.length) continue
          const answer = await api.plugin.request('diff.revert', { gen: state.gen, root: meta.root, path: meta.path, ids: picked2 })
          // Earlier files of the same pick may already be written: reload before saying why.
          if (answer.stale) {
            await load()
            return syncSel(localize('stale'))
          }
          if (answer.error) {
            await load()
            return syncSel(localize(answer.error))
          }
          removed += answer.removed || 0
          restored += answer.restored || 0
        }
        state.sel.clear()
        state.anchor = null
        offerUndo()
        await load()
        syncSel(L.revertDone({ removed, restored }))
      }

      $('sel-undo').onclick = async () => {
        const answer = await api.plugin.request('diff.undo', {})
        if (!answer.ok) {
          state.undoReady = 0
          clearTimeout(state.undoTimer)
          // A file the agent edited since the write stays as it is, and says so.
          return syncSel(answer.error ? localize(answer.error) : L.undoGone)
        }
        await load()
        // A pick that spanned files wrote several files: undo them one click at a time.
        if (answer.remaining > 0) return syncSel(L.undoLeft(answer.remaining))
        state.undoReady = 0
        clearTimeout(state.undoTimer)
        // An unchanged snapshot skips the re-render, so the bar has to be folded by hand.
        syncSel('')
      }

      // The picks are already in the document: a plain-lines stand-in for the moment the
      // worker's formatted block has not arrived yet (or could not be fetched).
      function fallbackBlock() {
        const lines = []
        for (const tr of document.querySelectorAll('tr.sel')) {
          const rows = state.rows.get(tr.dataset.key)
          const row = rows && rows.get(tr.dataset.row)
          if (row) lines.push(row.right?.text ?? row.left?.text ?? '')
        }
        return lines.join('\n')
      }

      $('sel-drag').addEventListener('dragstart', (event) => {
        const text = state.selBlock || fallbackBlock()
        if (!text.trim()) {
          event.preventDefault()
          return
        }
        event.dataTransfer.setData('text/plain', text)
        event.dataTransfer.effectAllowed = 'copy'
      })
      $('sel-drag').addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        $('sel-chat').click()
      })

      $('sel-clear').onclick = () => {
        state.sel.clear()
        state.anchor = null
        syncSel('')
      }

      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !selectedCount()) return
        state.sel.clear()
        state.anchor = null
        syncSel('')
      })

      setSplit(state.split)
      $('mode-split').onclick = () => setSplit(true)
      $('mode-inline').onclick = () => setSplit(false)
      // Swapping is the one bit of split layout worth remembering across reloads.
      $('swap').onclick = () => {
        state.swap = !state.swap
        localStorage.setItem('wd-swap', state.swap ? '1' : '0')
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
          render()
          return
        }
        // The columns trade places toward the side the new code lands on.
        const box = $('diff')
        box.style.setProperty('--wd-dx', state.swap ? '-16px' : '16px')
        box.classList.add('wd-out')
        setTimeout(() => {
          render()
          box.classList.remove('wd-out')
          box.classList.add('wd-in')
          setTimeout(() => box.classList.remove('wd-in'), 200)
        }, 130)
      }

      function updateFoldToggle() {
        const any = [...document.querySelectorAll('section.file')].some((s) => !s.classList.contains('collapsed'))
        const btn = $('fold-toggle')
        // One button, both directions: the icon shows what it will do next, so the state it
        // reflects is the DOM's own, not a guess made before the first render.
        btn.setAttribute('aria-label', any ? L.collapse : L.expand)
        btn.title = any ? L.collapse : L.expand
        btn.querySelector('.i-collapse').style.display = any ? '' : 'none'
        btn.querySelector('.i-expand').style.display = any ? 'none' : ''
      }

      $('fold-toggle').onclick = () => {
        const any = [...document.querySelectorAll('section.file')].some((s) => !s.classList.contains('collapsed'))
        for (const section of document.querySelectorAll('section.file')) setCollapsed(section, any, true)
        updateFoldToggle()
      }

      // GitLens's Switch Between Changes: jump to the first changed row of each hunk,
      // across every loaded file, wrapping at the ends like VS Code's F7 does.
      function changeAnchors() {
        // Hunk jumps must be able to land anywhere, so every slab is built first.
        flushAll()
        const out = []
        let group = ''
        for (const tr of document.querySelectorAll('#diff tr[data-row]')) {
          // A hunk opens with context rows (git's -U3): the anchor is its first
          // changed row, not its first row.
          if (!tr.querySelector('td.code.add, td.code.del')) continue
          const id = tr.dataset.key + '|' + tr.dataset.hunk
          if (id === group) continue
          group = id
          out.push(tr)
        }
        return out
      }

      function gotoChange(step) {
        const anchors = changeAnchors()
        if (!anchors.length) return
        const at = anchors.indexOf(state.navEl)
        const target =
          at < 0
            ? anchors[step > 0 ? 0 : anchors.length - 1]
            : anchors[(at + step + anchors.length) % anchors.length]
        // A jump into a folded file opens it, or the row would scroll nowhere.
        const section = target.closest('section.file')
        if (section?.classList.contains('collapsed')) setCollapsed(section, false, true)
        target.scrollIntoView({ block: 'center' })
        target.classList.remove('navflash')
        void target.offsetWidth
        target.classList.add('navflash')
        state.navEl = target
      }

      $('prevChange').onclick = () => gotoChange(-1)
      $('nextChange').onclick = () => gotoChange(1)

      // The content search: one box, Enter/Shift+Enter walk the matches, Esc clears then closes.
      $('sbtn').onclick = () => {
        const open = $('sinput').hidden
        $('sinput').hidden = !open
        $('scount').hidden = !open || !state.search.trim()
        $('sbtn').classList.toggle('on', open)
        if (open) $('sinput').focus()
      }
      let sTimer = null
      $('sinput').addEventListener('input', (event) => {
        const value = event.target.value
        clearTimeout(sTimer)
        sTimer = setTimeout(() => {
          state.search = value
          applySearch()
          // Marks land on built rows, so a search widens the loading queue.
          pump()
        }, 180)
      })
      // Cmd/Ctrl+F is the panel's own search: the page has no useful browser find.
      document.addEventListener('keydown', (event) => {
        if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'f') return
        event.preventDefault()
        if ($('sinput').hidden) $('sbtn').onclick()
        $('sinput').focus()
        $('sinput').select()
      })
      $('sinput').addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          gotoHit(event.shiftKey ? -1 : 1)
        } else if (event.key === 'Escape') {
          event.stopPropagation()
          if (state.search.trim()) {
            $('sinput').value = ''
            state.search = ''
            applySearch()
          } else {
            $('sinput').hidden = true
            $('scount').hidden = true
            $('sbtn').classList.remove('on')
            $('sbtn').focus()
          }
        }
      })

      // The stash view toggle: a whole-panel re-render, like a repo chip click.
      if (state.stashView) $('stashbtn').classList.add('on')
      $('stashbtn').onclick = () => {
        state.stashView = !state.stashView
        $('stashbtn').classList.toggle('on', state.stashView)
        render()
      }

      // The grouped file list toggle: re-renders the table of contents only.
      if (state.tree) $('treebtn').classList.add('on')
      $('treebtn').onclick = () => {
        state.tree = !state.tree
        localStorage.setItem('wd-tree', state.tree ? '1' : '0')
        $('treebtn').classList.toggle('on', state.tree)
        if (state.listArgs) renderList(state.listArgs.files, state.listArgs.multi)
      }

      let filterTimer = null
      $('filter').addEventListener('input', (event) => {
        const value = event.target.value
        clearTimeout(filterTimer)
        filterTimer = setTimeout(() => {
          state.query = value
          state.active = null
          applyFilter()
        }, 160)
      })
      // Escape clears the filter and gives the panel back its scrolling.
      $('filter').addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !$('filter').value) return
        event.stopPropagation()
        $('filter').value = ''
        state.query = ''
        state.active = null
        applyFilter()
      })

      let activeTick = null
      document.addEventListener(
        'scroll',
        () => {
          if (activeTick) return
          activeTick = requestAnimationFrame(() => {
            activeTick = null
            updateActive()
          })
        },
        true
      )

      let pending = null
      api.on('workspace.changed', (payload) => {
        const ctx = payload && payload.context
        const seen = ctx ? ctx.workspaceId || ctx.displayName : null
        const loaded =
          state.data && state.data.workspace ? state.data.workspace.workspaceId || state.data.workspace.name : null
        clearTimeout(pending)
        if (seen && loaded && seen !== loaded) {
          // The focus moved to another workspace: drop the old diff at once instead of
          // leaving the previous workspace's rows on screen while the new one loads.
          state.data = null
          state.error = null
          state.pendingName = ctx.displayName || seen
          state.noTerminal = false
          state.sel.clear()
          state.anchor = null
          state.repo = 'all'
          render()
          load()
          return
        }
        pending = setTimeout(load, 400)
      })
      // The worker watches the repositories, so a session that writes a file updates the panel.
      let pushed = null
      api.on('diff.changed', () => {
        // Reading a diff must not fight a running agent; reload once the panel is in sight.
        if (document.hidden) {
          state.dirty = true
          return
        }
        clearTimeout(pushed)
        pushed = setTimeout(load, 250)
      })
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && state.dirty) {
          state.dirty = false
          load()
        }
      })
      // Orca already sets the class and the --orca-* variables; keep them in step either way.
      api.on('theme', (payload) => {
        const dark = Boolean(payload && payload.colorScheme === 'dark')
        document.documentElement.classList.toggle('dark', dark)
      })

      // Follow the file editor's font, size and ligatures, and keep following when the
      // person changes a setting or zooms. Older Orca hosts do not know the call: keep the CSS.
      const applyTypography = (typo) => {
        if (!typo || !typo.cssFontFamily || !typo.fontSize) return
        const style = document.documentElement.style
        style.setProperty('--ed-font', typo.cssFontFamily)
        style.setProperty('--ed-size', typo.fontSize + 'px')
        style.setProperty('--ed-lig', typo.fontLigatures ? 'common-ligatures' : 'none')
      }
      if (api.host && api.host.has && api.host.has('editor.readTypography')) {
        api.host.call('editor.readTypography').then(applyTypography).catch(() => {})
        api.on('editor.typography.changed', applyTypography)
      }

      // First paint shows the loading hero; waiting for the first answer leaves a blank panel.
      render()
      load()