import { verifyMessage, getAddress, isAddress } from 'ethers';
// Holder proofs for token gating. A wallet signs one line naming the app it is for and the time, and
// pastes the proof (kzp_…) into that app. The app sends it to /api/gate, which checks the signature and
// reads the wallet's KAZVO live. "For" stops a proof made for one app being used in another, and the age
// limit stops an old proof being replayed later.
export const proofMessage = (address, app, issued) => `Kazvo holder proof\nWallet: ${address.toLowerCase()}\nFor: ${app}\nIssued: ${issued}`;
export const encodeProof = (address, app, issued, signature) => 'kzp_' + Buffer.from(JSON.stringify({ a: address, f: app, i: issued, s: signature })).toString('base64url');
export function decodeProof(proof) {
  try {
    const j = JSON.parse(Buffer.from(String(proof).replace(/^kzp_/, ''), 'base64url').toString('utf8'));
    if (!isAddress(j.a) || typeof j.f !== 'string' || typeof j.s !== 'string' || !Number.isInteger(j.i)) return null;
    return { address: getAddress(j.a), app: j.f.slice(0, 80), issued: j.i, signature: j.s };
  } catch { return null; }
}
/** The signer if the proof is valid and younger than maxAge seconds, else a reason. */
export function checkProof(p, maxAge = 900, now = Math.floor(Date.now() / 1000)) {
  if (!p) return { error: 'not a Kazvo holder proof' };
  if (p.issued > now + 60) return { error: 'proof is dated in the future' };
  if (now - p.issued > maxAge) return { error: `proof is older than ${maxAge} seconds, make a new one` };
  let signer; try { signer = verifyMessage(proofMessage(p.address, p.app, p.issued), p.signature); } catch { signer = null; }
  if (signer !== p.address) return { error: 'signature does not match the wallet' };
  return { ok: true };
}
