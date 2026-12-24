const db = require('../lib/db');
const auth = require('../lib/auth');
const ai = require('../lib/ai');
const P = require('../lib/prompts');
const ST = require('../lib/statutes');

const BASE = ['research', 'draft', 'translate', 'matters', 'clients', 'tasks', 'calendar'];
const PRO = [...BASE, 'arguments', 'analyze', 'judgment', 'kb', 'audit', 'billing', 'citecheck', 'brief'];
const PLANS = {
  starter: { label: 'Starter', seats: 3, quota: 300, features: BASE },
  professional: { label: 'Professional', seats: 15, quota: 2500, features: PRO },
  enterprise: { label: 'Enterprise', seats: 100, quota: 15000, features: PRO }
};
const TOOL_FEATURE = { research: 'research', arguments: 'arguments', bench: 'arguments', judgment: 'judgment', analyze: 'analyze', draft: 'draft', translate: 'translate', brief: 'brief', clientupdate: 'brief', daybrief: 'brief', citecheck: 'citecheck' };
const E = (s, m) => Object.assign(new Error(m), { status: s });
const today = () => new Date().toISOString().slice(0, 10);
const month = () => new Date().toISOString().slice(0, 7);
const str = (v, n = 500) => (v == null ? '' : String(v).trim().slice(0, n));
const pick = (b, spec) => { const o = {}; for (const [k, t] of Object.entries(spec)) { let v = b[k]; if (t === 'date') v = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null; else if (t === 'num') v = Number(v) || 0; else if (t === 'id') v = v ? str(v, 60) : null; else v = str(v, t); o[k] = v; } return o; };
async function own(ctx, table, id) { if (!id) throw E(400, 'Missing id.'); const r = await db.one(table, { id: str(id, 60), firm_id: ctx.f.id }); if (!r) throw E(404, 'Not found.'); return r; }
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
  } else if (tool === 'daybrief') {
    const t0 = today(), t1 = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const ms = (await db.find('matters', { firm_id: f.id, status: 'open' })).filter(m => m.next_hearing);
    const ts = (await db.find('tasks', { firm_id: f.id, done: false })).filter(t => t.due && String(t.due).slice(0, 10) <= t1);
    const line = m => `- ${m.title} | ${m.court || '-'} ${m.case_no || ''} | stage: ${m.stage || '-'} | client: ${m.client || '-'} | notes: ${String(m.notes || '').slice(0, 300)}`;
    const on = d => ms.filter(m => String(m.next_hearing).slice(0, 10) === d).map(line).join('\n') || '(none)';
    system = P.system(tool, lang);
    msgs = [{ role: 'user', content: `Today: ${t0}\n\nHEARINGS TODAY:\n${on(t0)}\n\nHEARINGS TOMORROW:\n${on(t1)}\n\nHEARING DATES THAT HAVE PASSED (need updating):\n${ms.filter(m => String(m.next_hearing).slice(0, 10) < t0).map(m => '- ' + m.title + ' (' + m.next_hearing + ')').join('\n') || '(none)'}\n\nTASKS DUE OR OVERDUE:\n${ts.map(t => `- ${t.title} (due ${t.due})`).join('\n') || '(none)'}` }];
  } else if (tool === 'brief' || tool === 'clientupdate') {
    const m = await own(ctx, 'matters', b.matter_id);
    const [hs, ts, its] = await Promise.all([db.find('hearings', { firm_id: f.id, matter_id: m.id }, { order: 'date.desc', limit: 12 }), db.find('tasks', { firm_id: f.id, matter_id: m.id }, { limit: 30 }), db.find('items', { firm_id: f.id, matter_id: m.id }, { select: 'kind,title', limit: 30 })]);
    system = P.system(tool, lang);
    msgs = [{ role: 'user', content: `MATTER: ${m.title}\nClient: ${m.client || '-'}\nOpposing party: ${m.opposing || '-'}\nCourt: ${m.court || '-'}  Case no: ${m.case_no || '-'}\nStage: ${m.stage || '-'}  Status: ${m.status}\nNext hearing: ${m.next_hearing || 'not fixed'}\nToday: ${today()}\n\nNOTES:\n${m.notes || '(none)'}\n\nHEARING HISTORY (latest first):\n${hs.map(h => `- ${String(h.date).slice(0, 10)}: ${h.summary || ''}${h.next_date ? ' (next: ' + h.next_date + ')' : ''}`).join('\n') || '(none)'}\n\nTASKS:\n${ts.map(t => `- [${t.done ? 'x' : ' '}] ${t.title}${t.due ? ' (due ' + t.due + ')' : ''}`).join('\n') || '(none)'}\n\nWORK ON FILE:\n${its.map(i => `- ${i.kind}: ${i.title}`).join('\n') || '(none)'}` }];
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
      let cid = b.client_id ? str(b.client_id, 60) : null, cname = str(b.client, 200);
      if (cid) { const c = await db.one('clients', { id: cid, firm_id: fid }); if (!c) throw E(400, 'Client not found.'); cname = cname || c.name; }
      const m = { client_id: cid, opposing: str(b.opposing, 200), title: str(b.title, 200), client: cname, court: str(b.court, 200), case_no: str(b.case_no, 100), stage: str(b.stage, 100), status: ['open', 'closed'].includes(b.status) ? b.status : 'open', notes: str(b.notes, 8000), next_hearing: /^\d{4}-\d{2}-\d{2}$/.test(b.next_hearing || '') ? b.next_hearing : null };
      if (!m.title) throw E(400, 'Title is required.');
      const row = b.id ? (await db.update('matters', { id: str(b.id, 60), firm_id: fid }, m))[0] : await db.insert('matters', { ...m, firm_id: fid, created_by: ctx.u.id });
      await log(ctx, b.id ? 'matter.update' : 'matter.create', m.title); return { matter: row };
    }
    case 'matters.delete': needFeature(ctx, 'matters'); for (const t of ['items', 'hearings', 'tasks', 'time_entries']) await db.remove(t, { firm_id: fid, matter_id: str(b.id, 60) }); await db.remove('matters', { id: str(b.id, 60), firm_id: fid }); await log(ctx, 'matter.delete'); return { ok: true };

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

    case 'team.list': return { users: await db.find('users', { firm_id: fid, active: true }, { select: 'id,name' }) };

    case 'clients.list': needFeature(ctx, 'clients'); return { clients: await db.find('clients', { firm_id: fid }, { order: 'name.asc' }) };
    case 'clients.save': {
      needFeature(ctx, 'clients'); const r = pick(b, { name: 150, phone: 40, email: 120, kind: 30, notes: 4000 }); if (!r.name) throw E(400, 'Name is required.');
      const row = b.id ? (await db.update('clients', { id: str(b.id, 60), firm_id: fid }, r))[0] : await db.insert('clients', { ...r, firm_id: fid, created_by: ctx.u.id });
      await log(ctx, 'client.save', r.name); return { client: row };
    }
    case 'clients.delete': needFeature(ctx, 'clients'); await db.remove('clients', { id: str(b.id, 60), firm_id: fid }); await db.update('matters', { client_id: str(b.id, 60), firm_id: fid }, { client_id: null }); return { ok: true };

    case 'hearings.list': await own(ctx, 'matters', b.matter_id); return { hearings: await db.find('hearings', { firm_id: fid, matter_id: str(b.matter_id, 60) }, { order: 'date.desc', limit: 200 }) };
    case 'hearings.save': {
      await own(ctx, 'matters', b.matter_id); const r = pick(b, { date: 'date', summary: 4000, next_date: 'date' }); if (!r.date) throw E(400, 'Hearing date is required.');
      const h = await db.insert('hearings', { ...r, matter_id: str(b.matter_id, 60), firm_id: fid, created_by: ctx.u.id });
      if (r.next_date) await db.update('matters', { id: str(b.matter_id, 60), firm_id: fid }, { next_hearing: r.next_date });
      await log(ctx, 'hearing.add'); return { hearing: h };
    }
    case 'hearings.delete': await db.remove('hearings', { id: str(b.id, 60), firm_id: fid }); return { ok: true };

    case 'tasks.list': { needFeature(ctx, 'tasks'); const f = { firm_id: fid }; if (b.matter_id) f.matter_id = str(b.matter_id, 60); return { tasks: await db.find('tasks', f, { order: 'due.asc', limit: 500 }) }; }
    case 'tasks.save': {
      needFeature(ctx, 'tasks'); const r = pick(b, { title: 300, due: 'date', assignee: 'id', matter_id: 'id' }); if (!r.title) throw E(400, 'Task title is required.');
      if (r.matter_id) await own(ctx, 'matters', r.matter_id);
      if (r.assignee && !(await db.one('users', { id: r.assignee, firm_id: fid }))) throw E(400, 'Assignee not found.');
      const row = b.id ? (await db.update('tasks', { id: str(b.id, 60), firm_id: fid }, r))[0] : await db.insert('tasks', { ...r, done: false, firm_id: fid, created_by: ctx.u.id });
      return { task: row };
    }
    case 'tasks.toggle': needFeature(ctx, 'tasks'); await db.update('tasks', { id: str(b.id, 60), firm_id: fid }, { done: !!b.done }); return { ok: true };
    case 'tasks.delete': needFeature(ctx, 'tasks'); await db.remove('tasks', { id: str(b.id, 60), firm_id: fid }); return { ok: true };

    case 'time.list': { needFeature(ctx, 'billing'); const f = { firm_id: fid }; if (b.matter_id) f.matter_id = str(b.matter_id, 60); return { entries: await db.find('time_entries', f, { order: 'date.desc', limit: 1000 }) }; }
    case 'time.save': {
      needFeature(ctx, 'billing'); const r = pick(b, { matter_id: 'id', date: 'date', hours: 'num', rate: 'num', description: 500 });
      await own(ctx, 'matters', r.matter_id);
      if (!(r.hours > 0 && r.hours <= 24)) throw E(400, 'Hours must be between 0 and 24.'); if (r.rate < 0) throw E(400, 'Invalid rate.'); if (!r.date) r.date = today();
      return { entry: await db.insert('time_entries', { ...r, billed: false, user_id: ctx.u.id, user_name: ctx.u.name, firm_id: fid }) };
    }
    case 'time.delete': needFeature(ctx, 'billing'); await db.remove('time_entries', { id: str(b.id, 60), firm_id: fid, billed: false }); return { ok: true };

    case 'invoices.list': { needFeature(ctx, 'billing'); const f = { firm_id: fid }; if (b.matter_id) f.matter_id = str(b.matter_id, 60); return { invoices: await db.find('invoices', f, { order: 'created_at.desc', limit: 500 }) }; }
    case 'invoices.create': {
      needFeature(ctx, 'billing'); const m = await own(ctx, 'matters', b.matter_id);
      const ids = (Array.isArray(b.entry_ids) ? b.entry_ids : []).map(x => str(x, 60));
      const es = (await db.find('time_entries', { firm_id: fid, matter_id: m.id, billed: false })).filter(e => ids.includes(e.id));
      const extras = (Array.isArray(b.extras) ? b.extras : []).slice(0, 10).map(x => ({ desc: str(x.desc, 200), amount: Math.max(0, Math.round(Number(x.amount) || 0)) })).filter(x => x.desc && x.amount);
      if (!es.length && !extras.length) throw E(400, 'Select at least one time entry or add an expense.');
      const lines = [...es.map(e => ({ date: String(e.date).slice(0, 10), desc: e.description || 'Professional services', hours: Number(e.hours), rate: Number(e.rate), amount: Math.round(e.hours * e.rate) })), ...extras.map(x => ({ date: today(), desc: x.desc, hours: 0, rate: 0, amount: x.amount }))];
      const subtotal = lines.reduce((s, l) => s + l.amount, 0), pct = Math.min(30, Math.max(0, Number(b.tax_pct) || 0)), tax = Math.round(subtotal * pct / 100);
      const n = (await db.find('invoices', { firm_id: fid }, { select: 'id' })).length + 1;
      const inv = await db.insert('invoices', { firm_id: fid, matter_id: m.id, client_name: m.client || '', matter_title: m.title, number: `INV-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`, date: today(), lines, subtotal, tax_pct: pct, tax, total: subtotal + tax, status: 'unpaid', notes: str(b.notes, 1000), created_by: ctx.u.id });
      for (const e of es) await db.update('time_entries', { id: e.id, firm_id: fid }, { billed: true });
      await log(ctx, 'invoice.create', inv.number); return { invoice: inv };
    }
    case 'invoices.status': needFeature(ctx, 'billing'); await db.update('invoices', { id: str(b.id, 60), firm_id: fid }, { status: ['paid', 'unpaid', 'void'].includes(b.status) ? b.status : 'unpaid' }); await log(ctx, 'invoice.status', b.status); return { ok: true };

    case 'search': {
      const q = str(b.q, 80).toLowerCase(); if (q.length < 2) return { results: [] };
      const has = (...a) => a.some(x => String(x || '').toLowerCase().includes(q)), out = [];
      (await db.find('matters', { firm_id: fid })).filter(m => has(m.title, m.client, m.opposing, m.case_no, m.court)).slice(0, 6).forEach(m => out.push({ type: 'matter', id: m.id, title: m.title, sub: [m.client, m.court, m.case_no].filter(Boolean).join(' · ') }));
      (await db.find('clients', { firm_id: fid })).filter(c => has(c.name, c.phone, c.email)).slice(0, 5).forEach(c => out.push({ type: 'client', id: c.id, title: c.name, sub: c.phone || 'Client' }));
      (await db.find('items', { firm_id: fid }, { select: 'id,kind,title' })).filter(i => has(i.title)).slice(0, 5).forEach(i => out.push({ type: 'item', id: i.id, title: i.title, sub: 'Saved ' + i.kind }));
      if (planOf(ctx.f).features.includes('kb')) (await db.find('kb', { firm_id: fid }, { select: 'id,title,tags' })).filter(k => has(k.title, k.tags)).slice(0, 4).forEach(k => out.push({ type: 'kb', id: k.id, title: k.title, sub: 'Knowledge base' }));
      return { results: out };
    }
    case 'conflict': {
      const q = str(b.q, 100).toLowerCase(); if (q.length < 2) throw E(400, 'Enter at least 2 characters.');
      const has = x => String(x || '').toLowerCase().includes(q), hits = [];
      (await db.find('clients', { firm_id: fid })).filter(c => has(c.name)).forEach(c => hits.push({ role: 'Client record', name: c.name }));
      (await db.find('matters', { firm_id: fid })).forEach(m => { if (has(m.client)) hits.push({ role: 'Client', name: m.client, matter: m.title, id: m.id }); if (has(m.opposing)) hits.push({ role: 'Opposing party', name: m.opposing, matter: m.title, id: m.id }); });
      await log(ctx, 'conflict.check'); return { hits };
    }

    case 'demo.seed': {
      needOwner(ctx); if ((await db.find('matters', { firm_id: fid }, { limit: 1 })).length) throw E(409, 'Sample data can only be loaded while there are no matters.');
      const d = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), me = ctx.u.id;
      const mkc = (n, p) => db.insert('clients', { firm_id: fid, name: '[Sample] ' + n, phone: p, kind: 'Individual', notes: 'Sample client', created_by: me });
      const c1 = await mkc('Gul Rehman Khan', '0300 1234567'), c2 = await mkc('Frontier Traders (Pvt) Ltd', '0345 7654321'), c3 = await mkc('Mrs. Sana Yousafzai', '0333 1112223');
      const mkm = (title, c, opp, court, no, stage, nh, notes) => db.insert('matters', { firm_id: fid, title: '[Sample] ' + title, client_id: c.id, client: c.name, opposing: opp, court, case_no: no, stage, next_hearing: d(nh), status: 'open', notes, created_by: me });
      const m1 = await mkm('State v. Bilal - FIR 214/2026 (bail)', c1, 'State', 'Court of Sessions, Peshawar', 'Bail 88/2026', 'Arguments', 1, 'Post-arrest bail. Prosecution likely to seek adjournment; challan not yet submitted.');
      const m2 = await mkm('Frontier Traders v. Demo Bank - recovery suit', c2, 'Demo Bank Ltd', 'Civil Court, Peshawar', 'Suit 412/2025', 'Evidence', 3, 'Plaintiff evidence part-recorded. Cross-examination of bank manager pending.');
      await mkm('Yousafzai v. Provincial Dept - writ (Art. 199)', c3, 'Provincial Department', 'Peshawar High Court', 'WP 1920-P/2026', 'Admission', 9, 'Service matter; seeking reinstatement.');
      await mkm('Yousafzai v. Yousafzai - family suit (maintenance)', c3, 'Husband', 'Family Court, Peshawar', 'Family 77/2026', 'Reconciliation', -2, 'Date has passed; update after checking order sheet.');
      await mkm('Khan v. Tenant - ejectment', c1, 'Tenant', 'Rent Controller, Peshawar', 'Rent 31/2026', 'Notice', 20, 'Tenant defaulted for 5 months.');
      await db.insert('hearings', { firm_id: fid, matter_id: m1.id, date: d(-12), summary: 'Notice issued to prosecution. Reply sought.', next_date: d(-5), created_by: me });
      await db.insert('hearings', { firm_id: fid, matter_id: m1.id, date: d(-5), summary: 'Police sought time for record. Adjourned.', next_date: d(1), created_by: me });
      await db.insert('hearings', { firm_id: fid, matter_id: m2.id, date: d(-20), summary: 'PW-1 examined in chief; cross reserved.', next_date: d(3), created_by: me });
      for (const [t, due, m] of [['Prepare bail arguments and case-law list', d(0), m1], ['Collect FIR copy and medical report', d(1), m1], ['Prepare cross-examination of bank manager', d(2), m2], ['Send fee reminder to client', d(5), null]]) await db.insert('tasks', { firm_id: fid, matter_id: m ? m.id : null, title: t, due, assignee: me, done: false, created_by: me });
      for (const [m, days, h, x] of [[m1, -12, 2, 'Conference with client, drafting bail application'], [m1, -5, 3, 'Court appearance and arguments'], [m2, -20, 4, 'Court appearance, examination in chief'], [m2, -3, 2.5, 'Preparation of cross-examination']]) await db.insert('time_entries', { firm_id: fid, matter_id: m.id, date: d(days), hours: h, rate: 8000, description: x, billed: false, user_id: me, user_name: ctx.u.name });
      await log(ctx, 'demo.seed'); return { ok: true };
    }
    case 'demo.clear': {
      needOwner(ctx); const ms = (await db.find('matters', { firm_id: fid })).filter(m => String(m.title).startsWith('[Sample]'));
      for (const m of ms) { for (const t of ['items', 'hearings', 'tasks', 'time_entries', 'invoices']) await db.remove(t, { firm_id: fid, matter_id: m.id }); await db.remove('matters', { id: m.id, firm_id: fid }); }
      for (const c of (await db.find('clients', { firm_id: fid })).filter(c => String(c.name).startsWith('[Sample]'))) await db.remove('clients', { id: c.id, firm_id: fid });
      await db.remove('tasks', { firm_id: fid, title: 'Send fee reminder to client' });
      await log(ctx, 'demo.clear'); return { ok: true };
    }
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
