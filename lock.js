// A link that ends in #the-password opens the book by itself. Browsers never send that part to the server.
(async () => {
  const $ = id => document.getElementById(id), say = t => { $('m').textContent = t; };
  const base = new URL('./', location.href).pathname, q = new URLSearchParams(location.search);
  const given = q.has('next') ? '' : decodeURIComponent(location.hash.slice(1));
  if (!('serviceWorker' in navigator) || !window.crypto || !crypto.subtle || !window.indexedDB) {
    $('f').hidden = true;
    return say('This browser can’t open the book. If you came from inside another app, copy the link and open it in Safari or Chrome. A private window can also be the cause.');
  }
  const go = () => {
    const n = new URL(q.get('next') || base + 'book/', location.origin);
    const inside = n.origin === location.origin && n.pathname.startsWith(base + 'book/');
    location.replace(inside ? n.pathname + n.search + (given ? '' : location.hash) : base + 'book/');
  };
  const ready = navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready);
  ready.catch(() => {});
  const unlock = async word => {
    $('b').disabled = true; say('Opening…');
    try {
      const cfg = await (await fetch('config.json', { cache: 'no-cache' })).json();
      // Forgive capitals, and spaces typed in place of hyphens.
      const keys = await Vault.derive(word.trim().toLowerCase().replace(/[\s\-‐-―]+/g, '-'), cfg);
      try { await Vault.open(keys, 'check', Uint8Array.from(atob(cfg.check), c => c.charCodeAt(0))); }
      catch (err) { say('That password didn’t work.'); $('p').focus(); return; }
      await Vault.remember(keys, Date.now() + 365 * 864e5);
      await ready; go();
    } catch (err) { say('Couldn’t open the book. Check your connection and try again.'); }
    finally { $('b').disabled = false; }
  };
  $('f').addEventListener('submit', e => { e.preventDefault(); unlock($('p').value); });
  if (given) return unlock(given);
  if (await Vault.recall().catch(() => null)) { await ready; go(); }
})();
