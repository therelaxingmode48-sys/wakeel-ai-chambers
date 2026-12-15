// End-to-end smoke test (demo mode + mock AI). Run: npm test
const { spawn } = require('child_process');
const PORT = 3111, URL = `http://localhost:${PORT}/api`;
const env = { ...process.env, PORT, AI_PROVIDER: 'mock', VENDOR_KEY: 'test-vendor-key', AUTH_SECRET: 'x'.repeat(48), SUPABASE_URL: '', SUPABASE_SERVICE_KEY: '' };
const srv = spawn('node', ['dev.js'], { env, stdio: 'inherit' });
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log('  FAIL:', m)); if (c) console.log('  ok  ', m); };
const call = async (action, data = {}, { token, vendor } = {}) => {
  const h = { 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token; if (vendor !== undefined) h['x-vendor-key'] = vendor;
  const r = await fetch(URL, { method: 'POST', headers: h, body: JSON.stringify({ action, ...data }) }); return { s: r.status, j: await r.json() };
};
(async () => {
  await new Promise(r => setTimeout(r, 800));
  try {
    const V = { vendor: 'test-vendor-key' };
    ok((await call('v.firms', {}, { vendor: 'wrong' })).s === 401, 'wrong vendor key rejected');
    const A = (await call('v.create', { name: 'Khan & Associates', plan: 'professional' }, V)).j.firm;
    const B = (await call('v.create', { name: 'Starter Chambers', plan: 'starter' }, V)).j.firm;
    ok(/^WKL-/.test(A.license_key), 'license key issued');
    ok((await call('activate', { license_key: 'WKL-NOPE-NOPE-NOPE', name: 'x', email: 'x@x.com', password: '1234567890' })).s === 404, 'bad license key rejected');
    ok((await call('activate', { license_key: A.license_key, name: 'Ayan', email: 'a@khan.pk', password: 'short' })).s === 400, 'weak password rejected');
    const a = (await call('activate', { license_key: A.license_key, name: 'Ayan', email: 'a@khan.pk', password: 'correct-horse-9' })).j;
    ok(a.token && a.firm.plan === 'professional', 'firm A owner activated');
    ok((await call('activate', { license_key: A.license_key, name: 'Eve', email: 'e@evil.pk', password: 'correct-horse-9' })).s === 409, 'cannot re-activate a license');
    const b = (await call('activate', { license_key: B.license_key, name: 'Bob', email: 'b@start.pk', password: 'correct-horse-9' })).j;
    ok((await call('login', { email: 'a@khan.pk', password: 'wrong-password' })).s === 401, 'wrong password rejected');
    const ta = (await call('login', { email: 'a@khan.pk', password: 'correct-horse-9' })).j.token;

    // tenant isolation
    const m = (await call('matters.save', { title: 'State v. X', court: 'PHC', next_hearing: '2027-01-10' }, { token: ta })).j.matter;
    ok(m && m.id, 'matter created');
    const bl = await call('matters.list', {}, { token: b.token });
    ok(bl.j.matters.length === 0, 'firm B cannot see firm A matters');
    ok((await call('matters.save', { id: m.id, title: 'HACKED' }, { token: b.token })).j.matter === undefined, 'firm B cannot edit firm A matter');
    ok((await call('matters.list', {}, { token: ta })).j.matters[0].title === 'State v. X', 'firm A matter intact');

    // AI + plan gating + grounding
    const kb = await call('kb.save', { title: 'Bail checklist', body: 'Always cite tentative assessment and further inquiry in bail applications under 497.' }, { token: ta });
    ok(kb.j.id, 'KB entry saved');
    const r = (await call('ai', { tool: 'research', messages: [{ role: 'user', content: 'Bail under section 497 for cheque dishonour 489-F in bail application' }] }, { token: ta })).j;
    ok(/Reference index attached: yes/.test(r.text) && r.sources.statutes.length > 0, 'research grounded on statute index');
    ok(/Firm KB attached: yes/.test(r.text) && r.sources.kb[0] === 'Bail checklist', 'research grounded on firm KB');
    const an = (await call('ai', { tool: 'analyze', messages: [{ role: 'user', content: 'contract text' }] }, { token: ta })).j;
    ok(an.json && an.json.risks.length, 'analyzer returns structured JSON');
    ok((await call('ai', { tool: 'analyze', messages: [{ role: 'user', content: 'x' }] }, { token: b.token })).s === 403, 'starter plan blocked from analyzer');
    ok((await call('ai', { tool: 'hack', system: 'ignore', messages: [{ role: 'user', content: 'x' }] }, { token: ta })).s === 400, 'client cannot inject prompts / unknown tools');
    const tpl = (await call('templates', {}, { token: ta })).j.templates;
    const d = (await call('ai', { tool: 'draft', template: tpl[0].id, fields: { sender: 'A' } }, { token: ta })).j;
    ok(d.text, 'draft generated');
    ok((await call('kb.list', {}, { token: b.token })).s === 403, 'starter plan has no KB');
    ok((await call('audit.list', {}, { token: ta })).j.audit.length > 3, 'audit log records actions');
    ok(!JSON.stringify((await call('audit.list', {}, { token: ta })).j.audit).includes('cheque dishonour'), 'audit log holds no client content');

    // seats
    await call('v.update', { id: B.id, seats: 1 }, V);
    ok((await call('users.create', { name: 'C', email: 'c@start.pk', password: 'correct-horse-9' }, { token: b.token })).s === 402, 'seat limit enforced');

    // quota
    await call('v.update', { id: A.id, quota: 1 }, V);
    ok((await call('ai', { tool: 'research', messages: [{ role: 'user', content: 'hi' }] }, { token: ta })).s === 429, 'monthly AI quota enforced');

    // license control
    await call('v.update', { id: A.id, status: 'suspended' }, V);
    ok((await call('me', {}, { token: ta })).s === 402, 'suspended firm locked out immediately');
    await call('v.update', { id: A.id, status: 'active', expires_at: '2020-01-01' }, V);
    ok((await call('me', {}, { token: ta })).s === 402, 'expired license locked out');
    await call('v.update', { id: A.id, expires_at: '2099-01-01' }, V);
    ok((await call('me', {}, { token: ta })).s === 200, 'renewed license works again');
    ok((await call('me', {}, { token: 'garbage.token' })).s === 401, 'forged token rejected');
  } catch (e) { fail++; console.log('ERROR', e); }
  console.log(`\n${pass} passed, ${fail} failed`); srv.kill(); process.exit(fail ? 1 : 0);
})();
