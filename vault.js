// Shared by the lock page, the service worker and the build script.
// Password -> PBKDF2 -> three separate keys: file names, IVs, and contents (AES-256-GCM).
(() => {
  const te = new TextEncoder(), S = globalThis.crypto.subtle;
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const unhex = s => Uint8Array.from(s.match(/../g), x => parseInt(x, 16));
  async function derive(password, cfg) {
    const base = await S.importKey('raw', te.encode(password.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveBits']);
    const bits = await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(cfg.salt), iterations: cfg.iterations }, base, 256);
    const hk = await S.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const get = (info, alg, use) => S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: te.encode(info) }, hk, alg, false, use);
    const mac = { name: 'HMAC', hash: 'SHA-256', length: 256 };
    return {
      data: await get('data', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']),
      name: await get('name', mac, ['sign']),
      iv: await get('iv', mac, ['sign'])
    };
  }
  async function nameFor(k, path) {
    const h = hex(await S.sign('HMAC', k.name, te.encode(path))).slice(0, 40);
    return h.slice(0, 2) + '/' + h.slice(2);
  }
  // The IV depends on path + contents, so an unchanged file encrypts identically and is not re-uploaded.
  async function seal(k, path, bytes) {
    const tag = te.encode(path + '\0' + hex(await S.digest('SHA-256', bytes)));
    const iv = new Uint8Array(await S.sign('HMAC', k.iv, tag)).slice(0, 12);
    const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(path) }, k.data, bytes));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  }
  async function open(k, path, blob) {
    const b = new Uint8Array(blob);
    return S.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: te.encode(path) }, k.data, b.slice(12));
  }
  // Keys are remembered on the device in IndexedDB, marked non-extractable.
  function db(mode, fn) {
    return new Promise((ok, no) => {
      const r = indexedDB.open('family-book', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction('kv', mode), q = fn(t.objectStore('kv'));
        t.oncomplete = () => { r.result.close(); ok(q.result); };
        t.onerror = () => { r.result.close(); no(t.error); };
      };
    });
  }
  const remember = (keys, until) => db('readwrite', s => s.put({ keys, until }, 'session'));
  const forget = () => db('readwrite', s => s.delete('session'));
  async function recall() {
    const s = await db('readonly', st => st.get('session'));
    return s && s.until > Date.now() ? s.keys : null;
  }
  globalThis.Vault = { derive, nameFor, seal, open, remember, forget, recall };
})();
