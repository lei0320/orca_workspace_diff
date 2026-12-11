/**
 * The bulk answers the panel fetches: one per visible file, a few at a time, all thrown away
 * together when the snapshot or the whitespace rule changes.
 *
 * These used to be five loose fields on `state` (queue, token, inflight, loaded, scrollTarget)
 * read from nine places, so every call site had to remember the same two checks — is this
 * answer stale, is this key already coming. Here the queue, the cache and the staleness token
 * are one thing: an answer either lands in the cache once or is dropped, and no caller can get
 * that wrong. Pure of the DOM, so the invariants are testable without a browser.
 */

/** A unit of work: which file, plus whatever the loader needs to ask for it. */
export type Job = { key: string }

export type Answers<A> = {
  /** New snapshot: drop every answer, the queue and anything in flight. */
  reset(): void
  /** Fetch this job unless its answer is cached, queued or already coming. */
  want(job: Job): void
  /** Re-fetch the cached answers this predicate keeps, without clearing them first. */
  refresh(match: (key: string) => boolean): void
  get(key: string): A | undefined
  keys(): string[]
  drop(key: string): void
  /** Nothing queued and nothing in flight. */
  idle(): boolean
  /** Start whatever the current width allows: a widening search must not wait for a landing. */
  kick(): void
}

export function createAnswers<A>(opts: {
  load: (job: Job) => Promise<A>
  onFill: (job: Job, answer: A) => void
  onFail: (job: Job, error: unknown) => void
  /** Called once the last answer of a burst has landed. */
  onIdle: () => void
  /** How many may be in flight at once. Read per pump: a search widens it mid-flight. */
  width: () => number
}): Answers<A> {
  // Each cached answer keeps the job that produced it: a refresh re-runs that job as-is.
  const cache = new Map<string, { answer: A; job: Job }>()
  const queue: Job[] = []
  const flying = new Set<string>()
  // Bumped by reset(): a job that started under an older token may not touch the new state.
  let token = 0

  const queued = (key: string) => queue.some((job) => job.key === key)

  function pump(): void {
    const mine = token
    while (flying.size < opts.width() && queue.length) {
      const job = queue.shift() as Job
      flying.add(job.key)
      opts
        .load(job)
        .then(
          (answer) => {
            if (mine !== token) return
            cache.set(job.key, { answer, job })
            opts.onFill(job, answer)
          },
          (error) => {
            if (mine !== token) return
            opts.onFail(job, error)
          }
        )
        .finally(() => {
          // reset() already emptied the set and moved the token on.
          if (mine !== token) return
          flying.delete(job.key)
          if (!queue.length && !flying.size) opts.onIdle()
          pump()
        })
    }
  }

  return {
    reset() {
      token++
      cache.clear()
      queue.length = 0
      flying.clear()
    },
    want(job) {
      if (cache.has(job.key) || flying.has(job.key) || queued(job.key)) return
      queue.push(job)
      pump()
    },
    refresh(match) {
      for (const [key, hit] of cache) {
        if (!match(key) || flying.has(key) || queued(key)) continue
        queue.push(hit.job)
      }
      pump()
    },
    get(key) {
      return cache.get(key)?.answer
    },
    keys() {
      return [...cache.keys()]
    },
    drop(key) {
      cache.delete(key)
    },
    idle() {
      return !queue.length && !flying.size
    },
    kick() {
      pump()
    }
  }
}
