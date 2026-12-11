// One file's section: its header actions (history, restore, copy path, open, viewed) and the
// body that shows its rows. Every collaborator comes in through `deps`, so this module keeps no
// state of its own and its contract is the list below.
export type SectionDeps = Record<string, any>

import { CHEVRON, HISTORY } from './icons.ts'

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
    chev.innerHTML = CHEVRON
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
      HISTORY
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
