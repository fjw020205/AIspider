import test from 'node:test'
import assert from 'node:assert/strict'
import {worker} from '../src/worker.ts'

test('Python worker responds over JSON Lines', async () => {
  const instance = worker()
  try { assert.equal(await instance.call('ping'), '就绪') }
  finally { instance.close() }
})
