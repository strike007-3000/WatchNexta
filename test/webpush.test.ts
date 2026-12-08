// Web Push: encrypt as a push service would receive it, then decrypt as the phone does (RFC 8291), and check the VAPID signature.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { b64u, encrypt, unb64u, validSub, vapidJwt } from '../src/server/webpush.ts'

const s = crypto.subtle, enc = new TextEncoder()
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) =>
  new Uint8Array(await s.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await s.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8))

test('aes128gcm payload decrypts on the receiving side', async () => {
  const ua = await s.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const uaPub = new Uint8Array(await s.exportKey('raw', ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16))
  const body = await encrypt({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: b64u(uaPub), auth: b64u(auth) } }, '{"title":"Hi"}')
  // Header: salt(16) | record size(4) | key length(1) | sender key(65) | ciphertext
  const salt = body.slice(0, 16), rs = new DataView(body.buffer).getUint32(16), as = body.slice(21, 21 + body[20]), ct = body.slice(21 + body[20])
  assert.equal(rs, 4096)
  const peer = await s.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await s.deriveBits({ name: 'ECDH', public: peer }, ua.privateKey, 256))
  const ikm = await hkdf(auth, shared, new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPub, ...as]), 32)
  const key = await s.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await s.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12) }, key, ct))
  assert.equal(plain.at(-1), 2, 'last-record delimiter')
  assert.equal(new TextDecoder().decode(plain.slice(0, -1)), '{"title":"Hi"}')
})

test('VAPID token is an ES256 JWT signed by the key pair', async () => {
  const kp = await s.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const v = { publicKey: b64u(new Uint8Array(await s.exportKey('raw', kp.publicKey))), privateKey: (await s.exportKey('jwk', kp.privateKey)).d!, subject: 'https://example.com' }
  const [h, p, sig] = (await vapidJwt('https://web.push.apple.com', v)).split('.')
  assert.ok(await s.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, unb64u(sig), enc.encode(`${h}.${p}`)))
  assert.equal(JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))).aud, 'https://web.push.apple.com')
})

test('only real push services are accepted as endpoints', () => {
  const keys = { p256dh: b64u(new Uint8Array(65)), auth: b64u(new Uint8Array(16)) }
  assert.ok(validSub({ endpoint: 'https://web.push.apple.com/abc', keys }))
  assert.ok(validSub({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys }))
  assert.ok(!validSub({ endpoint: 'https://evil.example/abc', keys }))
  assert.ok(!validSub({ endpoint: 'http://web.push.apple.com/abc', keys }))
  assert.ok(!validSub({ endpoint: 'https://web.push.apple.com.evil.example/abc', keys }))
  assert.ok(!validSub({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'x', auth: 'y' } }))
})
