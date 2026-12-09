/**
 * Jobs under one key run one at a time, in the order asked: each waits for the one before it to
 * settle, and a job that fails does not stop the next. Keys are forgotten once their queue is empty.
 */
const queues = new Map()

/** Run `job` after every job already queued under `key`; resolves or rejects as `job` does. */
export const serial = (key, job) => {
  const next = (queues.get(key) ?? Promise.resolve()).then(job)
  const tail = next.catch(() => {})
  queues.set(key, tail)
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key) })
  return next
}

/** Whether a job under `key` is waiting or running. */
export const queued = key => queues.has(key)
