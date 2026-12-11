// One file's section: its header actions (history, restore, copy path, open, viewed) and the
// body that shows its rows. Every collaborator comes in through `deps`, so this module keeps no
// state of its own and its contract is the list below.
export type SectionDeps = Record<string, any>

export function createSections(deps: SectionDeps) {
  const {
    api, L, state, el, statBar, headerAction, flashAction, openInEditor, copyText, localize,
    diffTable, settle, toggleSection, setCollapsed, isViewed, setViewed, offerUndo, load,
    toggleHistory, fileKey, icons
  } = deps as {
    api: any
    L: Record<string, any>
    state: Record<string, any>
    el: (tag: string, cls?: string | null, text?: string) => any
    statBar: (add: number, del: number) => any
    headerAction: (title: string, icon: string) => any
    flashAction: (btn: any, note: string, title: string) => void
    openInEditor: (entry: any) => Promise<string | null>
    copyText: (text: string) => Promise<boolean>
    localize: (code: string) => string
    diffTable: (file: any, key: string) => any
    settle: () => void
    toggleSection: (section: any) => void
    setCollapsed: (section: any, collapsed: boolean, byHand?: boolean) => void
    isViewed: (entry: any) => boolean
    setViewed: (entry: any, viewed: boolean) => void
    offerUndo: () => void
    load: () => Promise<void>
    toggleHistory: (entry: any, key: string, section: any, btn: any) => void
    fileKey: (entry: any) => string
    icons: { revert: string; copy: string; open: string }
  }

  function fileSection(entry: any, index: any, multi: any) {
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
    head.onkeydown = (event: any) => {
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
    hist.onclick = (event: any) => {
      event.stopPropagation()
      toggleHistory(entry, key, section, hist)
    }
    head.append(hist)
    // GitLens's `Restore Changes`: the whole file back to HEAD, worktree only. A write
    // on one click is a trap, so the first click only arms it.
    if (file.status !== 'A') {
      const back = headerAction(L.restore, icons.revert)
      let armed = false
      back.onclick = async (event: any) => {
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
    const copyBtn = headerAction(L.copyPath, icons.copy)
    copyBtn.onclick = async (event: any) => {
      event.stopPropagation()
      // The frame blocks clipboard writes; the worker's pbcopy route does not (0.17.3 lesson).
      const answer = await api.plugin.request('diff.copy', { text: label })
      const copied = answer.copied || (!answer.error && (await copyText(label)))
      flashAction(copyBtn, copied ? L.copiedShort : L.copyBlocked, L.copyPath)
    }
    const openBtn = headerAction(L.openEditor, icons.open)
    openBtn.onclick = async (event: any) => {
      event.stopPropagation()
      const note = await openInEditor(entry)
      if (note) flashAction(openBtn, note, L.openEditor)
    }
    head.append(copyBtn, openBtn)
    const seen = el('label', 'seenbox')
    seen.title = L.viewedTitle
    seen.onclick = (event: any) => event.stopPropagation()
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
    const cached = state.answers.get(key)
    if (cached) fillBody(body, cached, key)
    else body.textContent = L.loadingFile
    section.append(body)
    state.sections.set(key, section)
    state.meta.set(key, { repo: entry.repo, root: entry.root, path: entry.file.path })
    return section
  }

  // Truncation is a number the reader can act on: say how much is missing.
  function cutNote(answer: any) {
    return answer.cut ? L.cutRows(answer.cut) : L.truncated
  }

  function fillBody(body: any, answer: any, key: any) {
    body.textContent = ''
    if (answer.error) return body.append(el('div', 'note', localize(answer.error)))
    body.append(diffTable(answer.file, key))
    if (answer.truncated) body.append(el('div', 'note', cutNote(answer)))
    settle()
  }

  return { fileSection, cutNote, fillBody }
}
