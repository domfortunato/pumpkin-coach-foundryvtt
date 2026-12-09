// serial.mjs's `queued`: whether a key has a job waiting or running (chargen/create.mjs serveCreate
// refuses a second ask from one player while it does). The queue's order is tested in whisper.test.mjs.
import { expect, test } from 'vitest'
import { queued, serial } from '../../scripts/serial.mjs'

test('a key is queued while a job under it waits or runs, and forgotten once its queue is empty', async () => {
  let release
  const first = serial('q', () => new Promise(resolve => { release = resolve }))
  const second = serial('q', async () => 'second')
  expect(queued('q')).toBe(true)
  expect(queued('other')).toBe(false)
  // The first job starts once the queue's empty promise has settled.
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(queued('q')).toBe(true)
  release('first')
  await expect(first).resolves.toBe('first')
  await expect(second).resolves.toBe('second')
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(queued('q')).toBe(false)
})

test('a job that fails leaves its key forgotten too', async () => {
  await expect(serial('f', async () => { throw new Error('burnt toast') })).rejects.toThrow('burnt toast')
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(queued('f')).toBe(false)
})
