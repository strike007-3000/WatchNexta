// Prints a new VAPID key pair for push notifications. Run once: npm run vapid. Keep the private key secret.
import { b64u } from '../src/server/webpush.ts'
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']) as CryptoKeyPair
console.log(`VAPID_PUBLIC_KEY=${b64u(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)))}`)
console.log(`VAPID_PRIVATE_KEY=${(await crypto.subtle.exportKey('jwk', kp.privateKey)).d}`)
