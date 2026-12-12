/** Offline activation verifier. The application supplies pinned public keys.
 * An activation changes this gate only; it does not alter legacy APIs or rights.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const MAX_LICENSE_SECONDS = 30 * 86400;
const MAX_REVOCATION_SECONDS = 7 * 86400;
const MAX_REVOKED = 1024;
const MAX_LICENSE_TOKEN = 4096;
const MAX_REVOCATION_TOKEN = 131072;
const cleanId = value => typeof value === 'string' && /^[A-Za-z0-9._:@-]{1,96}$/.test(value);
const nonnegative = t => Number.isSafeInteger(t) && t >= 0;
const plain = o => !!o && Object.getPrototypeOf(o) === Object.prototype;
const b64url = text => btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function decode(part) {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('Invalid base64url');
  const raw = atob(part.replaceAll('-', '+').replaceAll('_', '/'));
  if (b64url(raw) !== part) throw new Error('Non-canonical base64url');
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}
function interval(c, max) {
  return nonnegative(c.iat) && nonnegative(c.exp) && c.exp > c.iat && c.exp - c.iat <= max;
}
function timeError(c, now, prefix) {
  return c.iat > now ? prefix + '-not-yet-valid' : c.exp <= now ? prefix + '-expired' : null;
}
function pinnedKey(key) {
  return key?.type === 'public' && key?.algorithm?.name === 'ECDSA' &&
    key.algorithm.namedCurve === 'P-256' && key.usages?.includes('verify');
}
function shape(payload, kind, opts) {
  if (!plain(payload) || payload.v !== 2 || payload.aud !== opts.audience) return false;
  if (kind === 'revocation') return interval(payload, MAX_REVOCATION_SECONDS) &&
    nonnegative(payload.serial) && Array.isArray(payload.revoked) &&
    payload.revoked.length <= MAX_REVOKED && payload.revoked.every(cleanId) &&
    new Set(payload.revoked).size === payload.revoked.length;
  if (payload.plan !== 'pro' || !interval(payload, MAX_LICENSE_SECONDS) ||
    !cleanId(payload.sub) || !cleanId(payload.id) || !cleanId(payload.installation) ||
    payload.installation !== opts.installationId || !nonnegative(payload.minRevocationSerial)) return false;
  if (payload.kind === 'individual') return payload.sub === opts.individualId;
  if (payload.kind === 'team') return payload.sub === opts.teamId;
  return false;
}
async function parse(token, kind, pins, opts, subtle) {
  if (!subtle || typeof token !== 'string' ||
    token.length > (kind === 'revocation' ? MAX_REVOCATION_TOKEN : MAX_LICENSE_TOKEN)) return null;
  try {
    const [kid, body, sig, ...extra] = token.split('.');
    if (extra.length || !cleanId(kid) || !body || !sig) return null;
    const pin = pins.get(kid);
    if (!pin?.purposes.has(kind)) return null;
    const signature = decode(sig);
    if (signature.length !== 64) return null;
    const bytes = decode(body);
    const msg = encoder.encode('gravity-field:v2:' + kind + ':' + kid + '.' + body);
    if (!await subtle.verify({name:'ECDSA',hash:'SHA-256'}, pin.key, signature, msg)) return null;
    const payload = JSON.parse(decoder.decode(bytes));
    return shape(payload, kind, opts) ? {payload, token} : null;
  } catch { return null; }
}

/** Storage is explicitly injected. Use a platform-secured authenticated,
 * atomic host adapter, or omit it for in-memory activation only.
 */
export function createGravityLicensing({audience, individualId, teamId, installationId, keys = [],
  storage, now = () => Math.floor(Date.now() / 1000), crypto = globalThis.crypto} = {}) {
  const validConfig = cleanId(audience) && cleanId(installationId) && (cleanId(individualId) || cleanId(teamId)) &&
    (individualId === undefined || cleanId(individualId)) && (teamId === undefined || cleanId(teamId));
  const options = { audience, individualId, teamId, installationId };
  const pins = new Map();
  if (!Array.isArray(keys)) throw new TypeError('Expected pinned public keys');
  for (const {id, key, purposes = ['license', 'revocation']} of keys) {
    if (!cleanId(id) || pins.has(id) || !pinnedKey(key) || !Array.isArray(purposes) || !purposes.length ||
      purposes.some(purpose => purpose !== 'license' && purpose !== 'revocation'))
      throw new TypeError('Invalid pinned public key configuration');
    pins.set(id, {key, purposes: new Set(purposes)});
  }
  if (storage !== undefined && (!storage || typeof storage.read !== 'function' || typeof storage.write !== 'function'))
    throw new TypeError('Expected a secure adapter implementing read/write');
  let activation = null, snapshot = null, floor = 0, watermark = 0, loaded = !storage;
  let queue = Promise.resolve();
  function serialized(action) {
    const next = queue.then(action);
    queue = next.catch(() => {});
    return next;
  }
  function time() {
    try {
      const t = now();
      if (!nonnegative(t) || t < watermark) return null;
      watermark = t;
      return t;
    } catch { return null; }
  }
  function status() {
    if (!validConfig || !crypto?.subtle || !pins.size) return {active:false, reason:'not-configured'};
    if (!loaded) return {active:false, reason:'restore-required'};
    const t = time();
    if (t === null) return {active:false, reason:'clock-rollback'};
    if (!activation) return {active:false, reason:'no-license'};
    const c = activation.payload;
    const details = {kind:c.kind, expiresAt:c.exp, revocationExpiresAt:snapshot?.payload.exp};
    const reason = timeError(c,t,'license') ??
      (!snapshot || snapshot.payload.serial < c.minRevocationSerial ? 'revocation-required' :
        timeError(snapshot.payload,t,'revocation') ??
        (snapshot.payload.revoked.includes(c.id) ? 'revoked' : 'active'));
    return {active:reason === 'active',reason,...details};
  }
  function reject(reason) { return {accepted:false, reason, status:status()}; }
  function accept() { const s = status(); return {accepted:true, reason:s.reason, status:s}; }
  const parseLicense = input => parse(input,'license',pins,options,crypto?.subtle);
  const parseRevocation = input => parse(input,'revocation',pins,options,crypto?.subtle);
  const sameSnapshot = (a,b) => a.payload.aud === b.payload.aud &&
    a.payload.iat === b.payload.iat && a.payload.exp === b.payload.exp &&
    a.payload.serial === b.payload.serial &&
    a.payload.revoked.length === b.payload.revoked.length &&
    a.payload.revoked.every((id,i)=>id === b.payload.revoked[i]);
  async function persist(a, s) {
    if (!storage) return;
    await storage.write({v:2, license:a?.token ?? null, revocation:s?.token ?? null,
      floor:Math.max(floor,s?.payload.serial ?? 0), clock:watermark});
  }
  function commit(a,s) {
    activation = a; snapshot = s;
    floor = Math.max(floor,s?.payload.serial ?? 0);
  }
  function rejectBase() {
    if (!validConfig || !crypto?.subtle || !pins.size) return 'not-configured';
    if (!loaded) return 'restore-required';
    return null;
  }
  function compareSnapshots(candidate) {
    if (!candidate) return 'invalid-revocation';
    if (candidate.payload.serial < floor) return 'stale-revocation';
    if (snapshot && candidate.payload.serial === floor && !sameSnapshot(snapshot,candidate)) return 'conflicting-revocation';
    return null;
  }
  return Object.freeze({
    status,
    restore: () => serialized(async () => {
      if (!validConfig || !crypto?.subtle || !pins.size) return reject('not-configured');
      if (loaded) return accept();
      let saved;
      try { saved = await storage.read(); } catch { return reject('storage-error'); }
      if (saved == null) { loaded = true; return accept(); }
      if (!plain(saved) || saved.v !== 2 || !nonnegative(saved.floor) || !nonnegative(saved.clock) ||
          !(saved.license === null || typeof saved.license === 'string') ||
          !(saved.revocation === null || typeof saved.revocation === 'string')) return reject('invalid-storage');
      const [a,s] = await Promise.all([
        saved.license === null ? null : parseLicense(saved.license),
        saved.revocation === null ? null : parseRevocation(saved.revocation)]);
      if ((saved.license !== null && !a) || (saved.revocation !== null && !s) ||
          (s ? s.payload.serial !== saved.floor : saved.floor !== 0 || a !== null)) return reject('invalid-storage');
      watermark = Math.max(watermark,saved.clock);
      floor = Math.max(floor,saved.floor);
      commit(a,s); loaded = true;
      return accept();
    }),
    activate: input => serialized(async () => {
      const b = rejectBase();
      if (b) return reject(b);
      if (!plain(input)) return reject('invalid-license');
      const {license,revocation} = input;
      const [a,s] = await Promise.all([parseLicense(license),
        revocation === undefined ? snapshot : parseRevocation(revocation)]);
      if (!a) return reject('invalid-license');
      const problem = compareSnapshots(s);
      if (problem) return reject(problem);
      const t = time();
      if (t === null) return reject('clock-rollback');
      const expiry = timeError(a.payload,t,'license') ?? timeError(s.payload,t,'revocation');
      if (expiry) return reject(expiry);
      if (s.payload.serial < a.payload.minRevocationSerial) return reject('revocation-required');
      // Record an otherwise authentic, current snapshot even when it rejects the
      // incoming entitlement; this stops the older snapshot granting access.
      const revoked = s.payload.revoked.includes(a.payload.id);
      const retained = revoked ? activation : a;
      try { await persist(retained,s); } catch { commit(null,s); return reject('storage-error'); }
      commit(retained,s);
      return revoked ? reject('revoked') : accept();
    }),
    applyRevocation: token => serialized(async () => {
      const b = rejectBase();
      if (b) return reject(b);
      const s = await parseRevocation(token);
      const problem = compareSnapshots(s);
      if (problem) return reject(problem);
      const t = time();
      if (t === null) return reject('clock-rollback');
      const expiry = timeError(s.payload,t,'revocation');
      if (expiry) return reject(expiry);
      try { await persist(activation,s); } catch { commit(null,s); return reject('storage-error'); }
      commit(activation,s);
      return accept();
    }),
    clear: () => serialized(async () => {
      const b = rejectBase();
      if (b) return reject(b);
      // Keep the revocation floor/snapshot; clearing is not a downgrade path.
      commit(null,snapshot);
      try { await persist(null,snapshot); } catch { return reject('storage-error'); }
      return accept();
    })
  });
}
