// Tiny data layer: Supabase REST (live) or in-memory (demo). Equality filters only; every query is tenant-scoped by callers.
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_KEY;
const live = !!(URL_ && KEY);
const mem = {};
const T = t => mem[t] || (mem[t] = []);
const q = f => Object.entries(f || {}).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=eq.${encodeURIComponent(v)}`).join('&');
const match = (r, f) => Object.entries(f || {}).every(([k, v]) => v === undefined || String(r[k]) === String(v));
async function rest(method, path, body) {
  const r = await fetch(URL_ + '/rest/v1/' + path, { method, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) { console.error('DB error', r.status, t.slice(0, 300)); throw Object.assign(new Error('Database error'), { status: 500 }); }
  return t ? JSON.parse(t) : [];
}
const sortBy = (rows, order) => { if (!order) return rows; const [f, d] = order.split('.'); return rows.sort((a, b) => ((a[f] ?? '') > (b[f] ?? '') ? 1 : (a[f] ?? '') < (b[f] ?? '') ? -1 : 0) * (d === 'desc' ? -1 : 1)); };
exports.live = live;
exports.find = async (t, f, o = {}) => {
  if (live) return rest('GET', `${t}?select=${o.select || '*'}&${q(f)}${o.order ? '&order=' + o.order : ''}${o.limit ? '&limit=' + o.limit : ''}`);
  let rows = sortBy(T(t).filter(r => match(r, f)).map(r => ({ ...r })), o.order); return o.limit ? rows.slice(0, o.limit) : rows;
};
exports.one = async (t, f) => (await exports.find(t, f, { limit: 1 }))[0] || null;
exports.insert = async (t, row) => {
  if (live) return (await rest('POST', t, row))[0];
  const r = { id: require('crypto').randomUUID(), created_at: new Date().toISOString(), ...row }; T(t).push(r); return { ...r };
};
exports.update = async (t, f, patch) => {
  if (live) return rest('PATCH', `${t}?${q(f)}`, patch);
  const rows = T(t).filter(r => match(r, f)); rows.forEach(r => Object.assign(r, patch)); return rows.map(r => ({ ...r }));
};
exports.remove = async (t, f) => {
  if (live) return rest('DELETE', `${t}?${q(f)}`);
  mem[t] = T(t).filter(r => !match(r, f)); return [];
};
// Full-text search over a firm's knowledge base
exports.search = async (f, text, limit = 4) => {
  const words = [...new Set((text.toLowerCase().match(/[a-z0-9]{4,}/g) || []))].slice(0, 8);
  if (!words.length) return [];
  if (live) return rest('GET', `kb?select=id,title,body,tags&${q(f)}&fts=wfts(english).${encodeURIComponent(words.join(' or '))}&limit=${limit}`);
  return T('kb').filter(r => match(r, f)).map(r => ({ r, s: words.filter(w => (r.title + ' ' + r.body + ' ' + (r.tags || '')).toLowerCase().includes(w)).length })).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.r);
};
