/* Verschlüsselte Ablage ohne Passwortabfrage: Im Datenstand, in den Tagessicherungen und im Browser-Speicher steht nur verschlüsselter Text.
   Den Schlüssel verwahrt das Add-on in einer eigenen Datei neben dem Datenstand (ohne Add-on: getrennt im Browser).
   Wer den ganzen Datenordner, die volle Home-Assistant-Sicherung oder die Sicherungsdatei hat, hat damit auch den Schlüssel.
   Verfahren: XChaCha20-Poly1305 aus vendor/noble.js. Die eingebaute WebCrypto der Browser scheidet aus, weil es sie nur über
   HTTPS gibt und Home Assistant im Heimnetz meist über HTTP läuft.
   Ablage: { v: 1, kid: Kennung des Schlüssels, nonce, ct }. Schlüsselbund: { current, keys: {kid: Schlüssel} }, alles Binäre als Base64. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var LOCAL = "stackwise-notfall-schluessel", AAD = "stackwise-notfall-v1", ring = null;
  function utf8(s) { return new root.TextEncoder().encode(s); }
  function b64(u) { var s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return root.btoa(s); }
  function unb64(s) { s = root.atob(s); var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function random(n) { return root.crypto.getRandomValues(new Uint8Array(n)); }
  function local() { try { return JSON.parse(root.localStorage.getItem(LOCAL)); } catch (e) { return null; } }
  function isBox(b) { return !!b && b.v === 1 && typeof b.kid === "string" && typeof b.nonce === "string" && typeof b.ct === "string"; }
  function has(kid) { return !!ring && Object.prototype.hasOwnProperty.call(ring.keys, kid); }
  /* Schlüsselbund holen. add: zusätzliche Schlüssel {kid: Schlüssel}, vorhandene bleiben. create: neuen anlegen, wenn es noch keinen gibt */
  function load(create, add) {
    var S = BN.server, L = local();
    if (S && S.on) {
      if (L && L.keys) add = Object.assign({}, L.keys, add);   // im Browser begonnen, jetzt mit Add-on: Schlüssel mitnehmen
      return S.req("POST", "api/notfall-key", { keys: add || {}, create: !!create }).then(function (r) {
        if (L) { try { root.localStorage.removeItem(LOCAL); } catch (e) { } }
        ring = r.current ? r : null; return ring;
      });
    }
    var r = L && L.keys ? L : ring || { current: null, keys: {} };
    Object.keys(add || {}).forEach(function (k) { if (!r.keys[k]) r.keys[k] = add[k]; if (!r.current) r.current = k; });
    if (!r.current && create) { var kid = b64(random(6)).replace(/[^A-Za-z0-9]/g, "x"); r.keys[kid] = b64(random(32)); r.current = kid; }
    if (r.current) { try { root.localStorage.setItem(LOCAL, JSON.stringify(r)); } catch (e) { return Promise.reject(new Error("Der Browser kann nichts speichern.")); } ring = r; }
    return Promise.resolve(ring);
  }
  function seal(data) {
    var nonce = random(24);
    return { v: 1, kid: ring.current, nonce: b64(nonce), ct: b64(root.BN_NOBLE.xchacha20poly1305(unb64(ring.keys[ring.current]), nonce, utf8(AAD)).encrypt(utf8(JSON.stringify(data)))) };
  }
  // Inhalt oder null, wenn der Schlüssel fehlt oder die Ablage verändert wurde
  function read(box) {
    if (!isBox(box) || !has(box.kid)) return null;
    try { return JSON.parse(new root.TextDecoder().decode(root.BN_NOBLE.xchacha20poly1305(unb64(ring.keys[box.kid]), unb64(box.nonce), utf8(AAD)).decrypt(unb64(box.ct)))); } catch (e) { return null; }
  }
  // Schlüssel zu einer Ablage für die Sicherungsdatei, damit sie auch auf einem neuen Gerät lesbar ist
  function keysFor(box) {
    if (!isBox(box)) return Promise.resolve({});
    return load(false).then(function () { if (!has(box.kid)) return {}; var o = {}; o[box.kid] = ring.keys[box.kid]; return o; });
  }
  BN.tresor = { load: load, seal: seal, read: read, isBox: isBox, keysFor: keysFor, ready: function () { return !!ring; }, has: has };
})(typeof window !== "undefined" ? window : globalThis);
