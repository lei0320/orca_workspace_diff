// GitLens's stash view: every stash of the chosen repositories, then one stash's file as a
// two-sided diff. Reads and writes the panel's state through `deps`, nothing hidden.
export function createStashView(deps: Record<string, any>) {
  const {
    api, L, ZH, state, $, el, localize, diffTable, cutNote, scheduleSearch, load,
    renderLoading, renderEmpty, renderStatusChips, FK
  } = deps as {
    api: any
    L: Record<string, any>
    ZH: boolean
    state: Record<string, any>
    $: (id: string) => any
    el: (tag: string, cls?: string | null, text?: string) => any
    localize: (code: string) => string
    diffTable: (file: any, key: string) => any
    cutNote: (answer: any) => string
    scheduleSearch: () => void
    load: () => Promise<void>
    renderLoading: (title: string, detail: string) => any
    renderEmpty: (title: string, detail: string) => any
    renderStatusChips: (counts: Map<string, number>) => void
    FK: Record<string, any>
  }

  // GitLens's stashes: every stash of the chosen repositories, newest first. A stash's
  // file opens as a two-sided diff against the stash's base, under a '\u0001'-suffixed
  // key so picks, anchors, and blame stay honest about where the lines came from.
  async function renderStashes(repos: any) {
    const diffBox = $('diff')
    const filesBox = $('files')
    filesBox.hidden = true
    $('treebtn').hidden = true
    $('filter').hidden = true
    $('fold-toggle').hidden = true
    renderStatusChips(new Map())
    $('summary-text').textContent = ''
    const shown = repos.filter((r: any) => state.repo === 'all' || r.name === state.repo)
    const box = el('div', 'stashes')
    diffBox.append(box)
    box.append(renderLoading(L.stashTitle, L.loadingFile))
    const groups = await Promise.all(shown.map(async (repo: any) => {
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
          answer = { error: String((error as any)?.message ?? error) }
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
  async function openStashFile(repo: any, stash: any, file: any, card: any, list: any) {
    list.hidden = true
    const pane = el('div', 'stashtail')
    card.append(pane)
    const skey = FK.stash(repo.path, stash.ref, file.path)
    let answer = state.extras[skey]
    pane.append(el('div', 'note', L.loadingFile))
    try {
      if (!answer) {
        answer = await api.plugin.request('diff.stash', { gen: state.gen, root: repo.path, path: file.path, ref: stash.ref })
        if (answer.stale) return load()
        state.extras[skey] = answer
      }
    } catch (error) {
      pane.textContent = ''
      pane.append(el('div', 'note', L.fileErr + localize(String((error as any)?.message ?? error))))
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

  return { renderStashes }
}
