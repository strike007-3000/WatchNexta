// Web Push sender on WebCrypto only: VAPID (RFC 8292) + aes128gcm payload encryption (RFC 8291). Used by functions/api/push and workers/notify.
export interface Sub { endpoint: string; keys: { p256dh: string; auth: string } }
export interface Vapid { publicKey: string; privateKey: string; subject: string } // keys: base64url raw public point / private scalar `d`

type Bytes = Uint8Array<ArrayBuffer>
const enc = new TextEncoder()
export const b64u = (b: Bytes) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const cat = (...a: Bytes[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length } return o }

// Only real push services: the Worker POSTs to whatever is stored, so nothing else may get in.
const HOSTS = /^(fcm\.googleapis\.com|[\w.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/
export function validSub(v: any): v is Sub {
  try {
    const u = new URL(v.endpoint)
    return u.protocol === 'https:' && HOSTS.test(u.hostname) && v.endpoint.length < 1000 && typeof v.keys?.p256dh === 'string' && typeof v.keys?.auth === 'string'
      && unb64u(v.keys.p256dh).length === 65 && unb64u(v.keys.auth).length === 16
  } catch { return false }
}

export async function vapidJwt(aud: string, v: Vapid, now = Date.now()) {
  const pub = unb64u(v.publicKey)
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: v.privateKey, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const part = (o: object) => b64u(enc.encode(JSON.stringify(o)))
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })}`
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(body))) // raw r||s, as JWT wants
  return `${body}.${b64u(sig)}`
}

const hkdf = async (salt: Bytes, ikm: Bytes, info: Bytes, bytes: number) =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8))

/** aes128gcm body for one subscription. `salt` and `local` are only passed in by tests. */
export async function encrypt(sub: Sub, payload: string, salt = crypto.getRandomValues(new Uint8Array(16)), local?: CryptoKeyPair) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth)
  const kp = local ?? await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const peer = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, kp.privateKey, 256))
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), ua, as), 32)
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(payload), new Uint8Array([2])))) // 2 = last record
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, ct) // record size 4096
}

/** Sends one push. Returns the push service's status: 201 delivered, 404/410 = subscription gone (drop it). */
export async function sendPush(sub: Sub, payload: object, v: Vapid): Promise<number> {
  const jwt = await vapidJwt(new URL(sub.endpoint).origin, v)
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { authorization: `vapid t=${jwt}, k=${v.publicKey}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'normal' },
    body: await encrypt(sub, JSON.stringify(payload)),
  })
  return r.status
}
export const gone = (status: number) => status === 404 || status === 410
