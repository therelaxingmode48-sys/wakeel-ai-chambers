const c = require('crypto');
const { live } = require('./db');
let SECRET = process.env.AUTH_SECRET || '';
if (!SECRET && !live) SECRET = c.randomBytes(32).toString('hex'); // demo mode only
exports.hash = pw => { const s = c.randomBytes(16).toString('hex'); return 'scrypt$' + s + '$' + c.scryptSync(pw, s, 32).toString('hex'); };
exports.verify = (pw, h) => { try { const [, s, x] = h.split('$'); return c.timingSafeEqual(c.scryptSync(pw, s, 32), Buffer.from(x, 'hex')); } catch { return false; } };
exports.sign = (p, ttl = 12 * 3600) => {
  if (!SECRET) throw Object.assign(new Error('Server misconfigured: AUTH_SECRET missing'), { status: 500 });
  const b = Buffer.from(JSON.stringify({ ...p, exp: Math.floor(Date.now() / 1000) + ttl })).toString('base64url');
  return b + '.' + c.createHmac('sha256', SECRET).update(b).digest('base64url');
};
exports.check = t => {
  try {
    if (!SECRET) return null;
    const [b, s] = String(t).split('.'); const e = c.createHmac('sha256', SECRET).update(b).digest('base64url');
    if (s.length !== e.length || !c.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
    const p = JSON.parse(Buffer.from(b, 'base64url')); return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
};
exports.safeEq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && c.timingSafeEqual(a, b); };
exports.licenseKey = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', g = () => Array.from(c.randomBytes(4), b => A[b % A.length]).join(''); return `WKL-${g()}-${g()}-${g()}`; };
