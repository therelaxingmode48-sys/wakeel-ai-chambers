const db = require('../lib/db');
const auth = require('../lib/auth');
const ai = require('../lib/ai');
const P = require('../lib/prompts');
const ST = require('../lib/statutes');

const PLANS = {
  starter: { label: 'Starter', seats: 3, quota: 300, features: ['research', 'draft', 'translate', 'matters'] },
  professional: { label: 'Professional', seats: 15, quota: 2500, features: ['research', 'draft', 'translate', 'matters', 'arguments', 'analyze', 'judgment', 'kb', 'audit'] },
  enterprise: { label: 'Enterprise', seats: 100, quota: 15000, features: ['research', 'draft', 'translate', 'matters', 'arguments', 'analyze', 'judgment', 'kb', 'audit'] }
};
const TOOL_FEATURE = { research: 'research', arguments: 'arguments', bench: 'arguments', judgment: 'judgment', analyze: 'analyze', draft: 'draft', translate: 'translate' };
const E = (s, m) => Object.assign(new Error(m), { status: s });
const today = () => new Date().toISOString().slice(0, 10);
const month = () => new Date().toISOString().slice(0, 7);
const str = (v, n = 500) => (v == null ? '' : String(v).trim().slice(0, n));
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---------- helpers ----------
const hits = new Map();
function limit(key, max, windowMs, msg) {
  const now = Date.now(), arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) throw E(429, msg); arr.push(now); hits.set(key, arr);
}
const used = f => (f.usage_month === month() ? f.usage_count || 0 : 0);
const planOf = f => PLANS[f.plan] || PLANS.starter;
function licenseCheck(f) {
  if (!f) throw E(401, 'Account not found');
  if (f.status !== 'active') throw E(402, 'This firm license is suspended. Contact your WakeelAI vendor.');
  if (f.expires_at && String(f.expires_at).slice(0, 10) < today()) throw E(402, 'This firm license has expired. Contact your WakeelAI vendor to renew.');
}
async function log(ctx, action, detail = '') {
  try { await db.insert('audit', { firm_id: ctx.f.id, user_id: ctx.u.id, user_name: ctx.u.name, action, detail: str(detail, 300) }); } catch (e) { /* never block on audit */ }
}
async function authed(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const p = auth.check(t); if (!p) throw E(401, 'Please sign in again.');
  const u = await db.one('users', { id: p.uid }); if (!u || !u.active) throw E(401, 'Account disabled.');
  const f = await db.one('firms', { id: u.firm_id }); licenseCheck(f);
  return { u, f };
}
const needFeature = (ctx, feat) => { if (!planOf(ctx.f).features.includes(feat)) throw E(403, 'Your plan does not include this feature.'); };
const needOwner = ctx => { if (ctx.u.role !== 'owner') throw E(403, 'Firm owner only.'); };
function meOf({ u, f }) {
  const pl = planOf(f);
  return { user: { id: u.id, name: u.name, email: u.email, role: u.role }, firm: { name: f.name, plan: f.plan, planLabel: pl.label, features: pl.features, seats: f.seats || pl.seats, quota: f.quota || pl.quota, used: used(f), expires_at: f.expires_at, letterhead: f.letterhead || {} } };
}
function loginResponse(u, f) { return { token: auth.sign({ uid: u.id }), ...meOf({ u, f }) }; }

// ---------- public ----------
async function login(b) {
  const email = str(b.email, 200).toLowerCase(), pw = String(b.password || '');
  limit('login:' + email, 8, 15 * 60 * 1000, 'Too many attempts. Try again in 15 minutes.');
  const u = await db.one('users', { email });
  if (!u || !u.active || !auth.verify(pw, u.pw_hash)) throw E(401, 'Wrong email or password.');
  const f = await db.one('firms', { id: u.firm_id }); licenseCheck(f);
  await db.update('users', { id: u.id }, { last_login: new Date().toISOString() });
  const ctx = { u, f }; await log(ctx, 'login');
  return loginResponse(u, f);
}
async function activate(b) {
  limit('activate', 10, 60 * 60 * 1000, 'Too many attempts.');
  const f = await db.one('firms', { license_key: str(b.license_key, 40).toUpperCase() });
  if (!f) throw E(404, 'Invalid license key.');
  licenseCheck(f);
  if ((await db.find('users', { firm_id: f.id }, { limit: 1 })).length) throw E(409, 'This license is already activated. Sign in instead.');
  const email = str(b.email, 200).toLowerCase(), name = str(b.name, 100), pw = String(b.password || '');
  if (!name || !emailOk(email)) throw E(400, 'Name and a valid email are required.');
  if (pw.length < 10) throw E(400, 'Password must be at least 10 characters.');
  if (await db.one('users', { email })) throw E(409, 'That email is already registered.');
  const u = await db.insert('users', { firm_id: f.id, name, email, pw_hash: auth.hash(pw), role: 'owner', active: true });
  await log({ u, f }, 'license.activated');
  return loginResponse(u, f);
}

// ---------- vendor (your licensing console) ----------
async function vendor(req, a, b) {
  if (!process.env.VENDOR_KEY) throw E(503, 'VENDOR_KEY is not configured on the server.');
  limit('vendor:' + (req.headers['x-forwarded-for'] || 'x'), 30, 10 * 60 * 1000, 'Too many requests.');
  if (!auth.safeEq(req.headers['x-vendor-key'] || '', process.env.VENDOR_KEY)) throw E(401, 'Invalid vendor key.');
  if (a === 'v.firms') {
    const firms = await db.find('firms', {}, { order: 'created_at.desc' });
    const users = await db.find('users', {}, { select: 'id,firm_id,active' });
    return { firms: firms.map(f => ({ ...f, used: used(f), users: users.filter(x => x.firm_id === f.id && x.active).length, activated: users.some(x => x.firm_id === f.id) })) };
  }
  if (a === 'v.create') {
    const plan = PLANS[b.plan] ? b.plan : 'starter', name = str(b.name, 150);
    if (!name) throw E(400, 'Firm name required.');
    const f = await db.insert('firms', { name, plan, license_key: auth.licenseKey(), seats: parseInt(b.seats) || PLANS[plan].seats, quota: parseInt(b.quota) || PLANS[plan].quota, status: 'active', expires_at: b.expires_at || null, usage_month: month(), usage_count: 0, letterhead: { name } });
    return { firm: f };
  }
  if (a === 'v.update') {
    const patch = {};
    if (PLANS[b.plan]) patch.plan = b.plan;
    if (b.seats) patch.seats = parseInt(b.seats); if (b.quota) patch.quota = parseInt(b.quota);
    if (['active', 'suspended'].includes(b.status)) patch.status = b.status;
    if (b.expires_at !== undefined) patch.expires_at = b.expires_at || null;
    if (b.name) patch.name = str(b.name, 150);
    await db.update('firms', { id: str(b.id, 60) }, patch); return { ok: true };
  }
  throw E(404, 'Unknown vendor action');
}

// ---------- AI ----------
const cleanMsgs = m => {
  let a = (Array.isArray(m) ? m : []).filter(x => x && ['user', 'assistant'].includes(x.role) && typeof x.content === 'string' && x.content.trim()).slice(-10).map(x => ({ role: x.role, content: x.content.slice(0, 60000) }));
  while (a.length && a[0].role !== 'user') a.shift();
  if (!a.length || a[a.length - 1].role !== 'user') throw E(400, 'Empty request.');
  return a;
};
async function runAI(ctx, b) {
  const { u, f } = ctx, tool = b.tool, feat = TOOL_FEATURE[tool];
  if (!feat) throw E(400, 'Unknown tool.');
  needFeature(ctx, feat);
  limit('ai:' + u.id, 30, 5 * 60 * 1000, 'Slow down a little - too many requests in a short time.');
  const quota = f.quota || planOf(f).quota;
  if (used(f) >= quota) throw E(429, 'Your firm has used its monthly AI allowance. Contact your vendor to top up.');
  const opt = b.options || {};
  const lang = ['Urdu', 'Bilingual'].includes(opt.language) ? opt.language : 'English';
  let system, msgs, sources = { statutes: [], kb: [] }, max = 3000;

  if (tool === 'draft') {
    const tpl = P.TEMPLATES.find(t => t.id === b.template); if (!tpl) throw E(400, 'Unknown template.');
    system = P.DRAFT_SYSTEM; max = 4500;
    msgs = [{ role: 'user', content: P.draftPrompt(tpl, b.fields || {}, lang, opt.extra) }];
  } else {
    msgs = cleanMsgs(b.messages);
    const last = msgs[msgs.length - 1].content;
    if (tool === 'translate') msgs[msgs.length - 1].content = `Direction: ${opt.direction === 'ur-en' ? 'Urdu to English' : 'English to Urdu'}\n\n${last}`;
    let ctxText = '';
    if (['research', 'arguments', 'bench'].includes(tool)) {
      const refs = ST.refs(last); sources.statutes = refs.map(r => `${r.law}, ${r.ref}`);
      if (refs.length) ctxText += `\n\nREFERENCE INDEX (provisions that may be relevant; verify against current text before relying):\n${ST.fmt(refs)}`;
      if (planOf(f).features.includes('kb') && opt.useKb !== false) {
        const kb = await db.search({ firm_id: f.id }, last, 4); sources.kb = kb.map(k => k.title);
        if (kb.length) ctxText += `\n\nFIRM KNOWLEDGE BASE EXCERPTS (internal firm notes; may be outdated; use if relevant):\n` + kb.map(k => `### ${k.title}\n${String(k.body).slice(0, 1500)}`).join('\n\n');
      }
    }
    system = P.system(tool, lang, ctxText);
  }
  const text = await ai.complete(system, msgs, { max });
  await db.update('firms', { id: f.id }, { usage_month: month(), usage_count: used(f) + 1 });
  await log(ctx, 'ai.' + tool, `${msgs[msgs.length - 1].content.length} chars`);   // no client content is logged
  if (tool === 'analyze') {
    try { const s = text.indexOf('{'), e = text.lastIndexOf('}'); return { json: JSON.parse(text.slice(s, e + 1)), text }; } catch { return { text }; }
  }
  return { text, sources };
}

// ---------- router ----------
async function route(req, b) {
  const a = b.action;
  if (a === 'login') return login(b);
  if (a === 'activate') return activate(b);
  if (a && a.startsWith('v.')) return vendor(req, a, b);
  const ctx = await authed(req), fid = ctx.f.id;

  switch (a) {
    case 'me': return meOf(ctx);
    case 'templates': return { templates: P.TEMPLATES };
    case 'ai': return runAI(ctx, b);

    case 'matters.list': needFeature(ctx, 'matters'); return { matters: await db.find('matters', { firm_id: fid }, { order: 'next_hearing.asc' }) };
    case 'matters.save': {
      needFeature(ctx, 'matters');
      const m = { title: str(b.title, 200), client: str(b.client, 200), court: str(b.court, 200), case_no: str(b.case_no, 100), stage: str(b.stage, 100), status: ['open', 'closed'].includes(b.status) ? b.status : 'open', notes: str(b.notes, 8000), next_hearing: /^\d{4}-\d{2}-\d{2}$/.test(b.next_hearing || '') ? b.next_hearing : null };
      if (!m.title) throw E(400, 'Title is required.');
      const row = b.id ? (await db.update('matters', { id: str(b.id, 60), firm_id: fid }, m))[0] : await db.insert('matters', { ...m, firm_id: fid, created_by: ctx.u.id });
      await log(ctx, b.id ? 'matter.update' : 'matter.create', m.title); return { matter: row };
    }
    case 'matters.delete': needFeature(ctx, 'matters'); await db.remove('items', { firm_id: fid, matter_id: str(b.id, 60) }); await db.remove('matters', { id: str(b.id, 60), firm_id: fid }); await log(ctx, 'matter.delete'); return { ok: true };

    case 'items.list': { const f = { firm_id: fid }; if (b.matter_id) f.matter_id = str(b.matter_id, 60); return { items: await db.find('items', f, { select: 'id,matter_id,kind,title,created_at', order: 'created_at.desc', limit: 300 }) }; }
    case 'items.get': { const it = await db.one('items', { id: str(b.id, 60), firm_id: fid }); if (!it) throw E(404, 'Not found'); return { item: it }; }
    case 'items.save': {
      const kinds = ['research', 'arguments', 'bench', 'draft', 'analyze', 'judgment', 'translate', 'note'];
      let mid = b.matter_id ? str(b.matter_id, 60) : null;
      if (mid && !(await db.one('matters', { id: mid, firm_id: fid }))) throw E(400, 'Matter not found.');
      const it = await db.insert('items', { firm_id: fid, matter_id: mid, kind: kinds.includes(b.kind) ? b.kind : 'note', title: str(b.title, 200) || 'Untitled', content: str(b.content, 200000), created_by: ctx.u.id });
      await log(ctx, 'item.save', it.title); return { id: it.id };
    }
    case 'items.delete': await db.remove('items', { id: str(b.id, 60), firm_id: fid }); return { ok: true };

    case 'kb.list': needFeature(ctx, 'kb'); return { items: await db.find('kb', { firm_id: fid }, { order: 'created_at.desc', limit: 500 }) };
    case 'kb.save': { needFeature(ctx, 'kb'); const t = str(b.title, 200), body = str(b.body, 50000); if (!t || !body) throw E(400, 'Title and text required.'); const r = await db.insert('kb', { firm_id: fid, title: t, body, tags: str(b.tags, 200), created_by: ctx.u.id }); await log(ctx, 'kb.add', t); return { id: r.id }; }
    case 'kb.delete': needFeature(ctx, 'kb'); await db.remove('kb', { id: str(b.id, 60), firm_id: fid }); await log(ctx, 'kb.delete'); return { ok: true };

    case 'users.list': needOwner(ctx); return { users: (await db.find('users', { firm_id: fid }, { select: 'id,name,email,role,active,last_login' })) };
    case 'users.create': {
      needOwner(ctx);
      const act = (await db.find('users', { firm_id: fid, active: true }, { select: 'id' })).length;
      if (act >= (ctx.f.seats || planOf(ctx.f).seats)) throw E(402, 'Seat limit reached. Ask your vendor to add seats.');
      const email = str(b.email, 200).toLowerCase(), name = str(b.name, 100), pw = String(b.password || '');
      if (!name || !emailOk(email)) throw E(400, 'Name and a valid email are required.');
      if (pw.length < 10) throw E(400, 'Password must be at least 10 characters.');
      if (await db.one('users', { email })) throw E(409, 'Email already registered.');
      await db.insert('users', { firm_id: fid, name, email, pw_hash: auth.hash(pw), role: b.role === 'owner' ? 'owner' : 'member', active: true });
      await log(ctx, 'user.create', email); return { ok: true };
    }
    case 'users.update': {
      needOwner(ctx);
      const target = await db.one('users', { id: str(b.id, 60), firm_id: fid }); if (!target) throw E(404, 'User not found');
      const patch = {};
      if (typeof b.active === 'boolean') { if (target.id === ctx.u.id) throw E(400, 'You cannot deactivate yourself.'); patch.active = b.active; }
      if (b.password) { if (String(b.password).length < 10) throw E(400, 'Password must be at least 10 characters.'); patch.pw_hash = auth.hash(String(b.password)); }
      await db.update('users', { id: target.id, firm_id: fid }, patch); await log(ctx, 'user.update', target.email); return { ok: true };
    }
    case 'firm.update': {
      needOwner(ctx); const l = b.letterhead || {};
      const lh = { name: str(l.name, 150), address: str(l.address, 300), phone: str(l.phone, 60), email: str(l.email, 100), footer: str(l.footer, 300), color: /^#[0-9a-fA-F]{6}$/.test(l.color || '') ? l.color : '#1a5c3a' };
      await db.update('firms', { id: fid }, { letterhead: lh }); await log(ctx, 'firm.letterhead'); return { letterhead: lh };
    }
    case 'audit.list': needOwner(ctx); needFeature(ctx, 'audit'); return { audit: await db.find('audit', { firm_id: fid }, { order: 'created_at.desc', limit: 200 }) };
  }
  throw E(404, 'Unknown action');
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 2e6) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
}
module.exports = async (req, res) => {
  const send = (s, o) => { res.statusCode = s; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  try {
    if (req.method === 'GET') return send(200, { ok: true, mode: db.live ? 'live' : 'demo', ai: ai.configured() });
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    send(200, await route(req, await readBody(req)));
  } catch (e) {
    if (e.status) send(e.status, { error: e.message }); else { console.error(e); send(500, { error: 'Server error' }); }
  }
};
