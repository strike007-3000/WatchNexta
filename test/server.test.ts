// Server-side checks: run by `npm test` (tsx, no type-check; functions/ has its own tsconfig).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { issue, valid } from '../functions/_middleware.ts'
import { validShape } from '../src/lib/shape.ts'

test('session cookie: valid when fresh, rejected when expired, forged or for another passphrase', async () => {
  const now = Date.now(), t = await issue('pass', now)
  assert.ok(await valid('pass', t, now + 1000))
  assert.ok(!(await valid('pass', t, now + 31 * 864e5)), 'expires server-side after 30 days')
  assert.ok(!(await valid('other', t, now)), 'rotating the passphrase signs everyone out')
  assert.ok(!(await valid('pass', `${now + 5}.${t.split('.')[1]}`, now + 10)), 'timestamp is signed')
  assert.ok(!(await valid('pass', 'deadbeef', now)), 'old unsigned cookies are rejected')
})

test('validShape blocks values that would crash the app', () => {
  assert.ok(validShape('wc:library', null))
  assert.ok(validShape('wc:library', { shows: [{ id: 'tt1' }] }))
  assert.ok(!validShape('wc:library', { shows: 'x' }))
  assert.ok(!validShape('wc:upNext', { tmdbId: 1 }))
  assert.ok(validShape('wc:upNext', [{ tmdbId: 1 }]))
  assert.ok(!validShape('wc:dismissed', ['1']))
  assert.ok(!validShape('wc:visits', []))
  assert.ok(!validShape('wc:unknown', {}))
})
