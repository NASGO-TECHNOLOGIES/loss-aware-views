// sha256_sync.js
// Synchronous SHA-256 for the browser - pure ES2022, no dependency.
//
// Why: Engine 2 calls a hash synchronously internally (in a Node environment
// require('crypto').createHash). In the browser, crypto.subtle.digest is
// asynchronous and therefore unusable inside the pure functions of Engine 2.
// This file delivers the same hash, purely synchronously.
//
// Exports:
//   sha256Hex(text)        -> 64 lowercase hex characters
//   sha256Bytes(bytes)     -> Uint8Array(32)
//   sha256HexOfBytes(b)    -> 64 hex characters
//   utf8Bytes(text)        -> Uint8Array (UTF-8 encoding of the text)
//
// The UTF-8 encoding is implemented here (no dependency on TextEncoder),
// but behaves exactly like TextEncoder or Buffer.from(text, 'utf8'):
// lone surrogates become U+FFFD.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

const HEX = (() => {
  const t = new Array(256);
  for (let i = 0; i < 256; i++) t[i] = (i < 16 ? '0' : '') + i.toString(16);
  return t;
})();

/**
 * UTF-8 encoding of a JavaScript string.
 * Lone surrogates (unpaired high/low surrogates) are replaced - as with
 * TextEncoder - by U+FFFD.
 * @param {string} text
 * @returns {Uint8Array}
 */
export function utf8Bytes(text) {
  if (typeof text !== 'string') {
    throw new TypeError('utf8Bytes expects a string');
  }
  const n = text.length;
  // Upper bound: a BMP character takes at most 3 bytes; a surrogate pair
  // is 2 characters for 4 bytes. So 3 * n is always enough.
  const out = new Uint8Array(n * 3);
  let p = 0;
  for (let i = 0; i < n; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      const low = i + 1 < n ? text.charCodeAt(i + 1) : 0;
      if (low >= 0xdc00 && low <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
        i++;
      } else {
        cp = 0xfffd;
      }
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      cp = 0xfffd;
    }
    if (cp < 0x80) {
      out[p++] = cp;
    } else if (cp < 0x800) {
      out[p++] = 0xc0 | (cp >> 6);
      out[p++] = 0x80 | (cp & 0x3f);
    } else if (cp < 0x10000) {
      out[p++] = 0xe0 | (cp >> 12);
      out[p++] = 0x80 | ((cp >> 6) & 0x3f);
      out[p++] = 0x80 | (cp & 0x3f);
    } else {
      out[p++] = 0xf0 | (cp >> 18);
      out[p++] = 0x80 | ((cp >> 12) & 0x3f);
      out[p++] = 0x80 | ((cp >> 6) & 0x3f);
      out[p++] = 0x80 | (cp & 0x3f);
    }
  }
  return out.subarray(0, p);
}

/**
 * SHA-256 over a byte array.
 * @param {Uint8Array|ArrayLike<number>} bytes
 * @returns {Uint8Array} 32 Bytes
 */
export function sha256Bytes(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  const len = data.length;

  // Padding: 0x80, then zeros, then 8 bytes of bit length (big endian).
  const blocks = ((len + 8) >>> 6) + 1;
  const total = blocks << 6;

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  // The tail starts at the last partial block and is 64 or 128 bytes
  // long: remaining data + 0x80 + zeros + 8 bytes of bit length.
  const tailStart = (len >>> 6) << 6;
  const tail = new Uint8Array(total - tailStart);
  tail.set(data.subarray(tailStart), 0);
  tail[len - tailStart] = 0x80;
  // Bit length, 64 bits big endian. High part = floor(len / 2**29).
  const hiBits = Math.floor(len / 536870912);
  const loBits = (len << 3) >>> 0;
  const tl = tail.length;
  tail[tl - 8] = (hiBits >>> 24) & 0xff;
  tail[tl - 7] = (hiBits >>> 16) & 0xff;
  tail[tl - 6] = (hiBits >>> 8) & 0xff;
  tail[tl - 5] = hiBits & 0xff;
  tail[tl - 4] = (loBits >>> 24) & 0xff;
  tail[tl - 3] = (loBits >>> 16) & 0xff;
  tail[tl - 2] = (loBits >>> 8) & 0xff;
  tail[tl - 1] = loBits & 0xff;

  for (let off = 0; off < total; off += 64) {
    let src, base;
    if (off < tailStart) {
      src = data;
      base = off;
    } else {
      src = tail;
      base = off - tailStart;
    }
    for (let i = 0; i < 16; i++) {
      const j = base + (i << 2);
      w[i] = ((src[j] << 24) | (src[j + 1] << 16) | (src[j + 2] << 8) | src[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < 8; i++) {
    const v = hs[i];
    out[i * 4] = (v >>> 24) & 0xff;
    out[i * 4 + 1] = (v >>> 16) & 0xff;
    out[i * 4 + 2] = (v >>> 8) & 0xff;
    out[i * 4 + 3] = v & 0xff;
  }
  return out;
}

/**
 * SHA-256 over a byte array, as a hex string.
 * @param {Uint8Array|ArrayLike<number>} bytes
 * @returns {string} 64 hex characters (lowercase)
 */
export function sha256HexOfBytes(bytes) {
  const d = sha256Bytes(bytes);
  let s = '';
  for (let i = 0; i < 32; i++) s += HEX[d[i]];
  return s;
}

/**
 * SHA-256 over a text (UTF-8), as a hex string.
 * Equivalent to crypto.createHash('sha256').update(text, 'utf8').digest('hex').
 * @param {string} text
 * @returns {string} 64 hex characters (lowercase)
 */
export function sha256Hex(text) {
  if (typeof text !== 'string') {
    throw new TypeError('sha256Hex expects a string');
  }
  return sha256HexOfBytes(utf8Bytes(text));
}

export default sha256Hex;
