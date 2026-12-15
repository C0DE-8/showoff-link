import test from 'node:test'
import assert from 'node:assert/strict'
import { withOwnerPreview } from '../src/api/ownerPreview.js'

const denied = (status, signedIn = true) => ({
  response: { status },
  config: { headers: signedIn ? { Authorization: 'Bearer test' } : {} },
})

test('creator can use the server-verified preview after a shared photo denial', async () => {
  const photo = { data: 'preview' }
  const result = await withOwnerPreview(() => Promise.reject(denied(403)), () => photo)
  assert.equal(result, photo)
})

test('recipient success, expired links, and signed-out visits skip the owner route', async () => {
  const unexpected = () => assert.fail('unexpected preview')
  assert.equal(await withOwnerPreview(() => 'photo', unexpected), 'photo')
  for (const error of [denied(410), denied(401), denied(403, false), denied(404)]) {
    await assert.rejects(withOwnerPreview(() => Promise.reject(error), unexpected), e => e === error)
  }
})

test('an unrelated account remains denied when the owner query finds no match', async () => {
  const error = denied(403)
  await assert.rejects(withOwnerPreview(
    () => Promise.reject(error), () => Promise.reject(denied(404)),
  ), e => e === error)
})
