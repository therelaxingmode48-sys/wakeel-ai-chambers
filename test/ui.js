// Browser-less UI test (jsdom). Setup once: npm i -D jsdom   Run: node test/ui.js
const { JSDOM, VirtualConsole } = require('jsdom');
const { spawn } = require('child_process');
const PORT = 3113, BASE = `http://localhost:${PORT}`;
const srv = spawn('node', ['dev.js'], { cwd: require('path').join(__dirname, '..'), env: { ...process.env, PORT, AI_PROVIDER: 'mock', VENDOR_KEY: 'k', AUTH_SECRET: 'x'.repeat(48), SUPABASE_URL: '', SUPABASE_SERVICE_KEY: '' }, stdio: 'ignore' });
const wait = ms => new Promise(r => setTimeout(r, ms));
let errs = [], pass = 0;
(async () => {
  await wait(900);
  const lic = (await (await fetch(BASE + '/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vendor-key': 'k' }, body: JSON.stringify({ action: 'v.create', name: 'Test Chambers', plan: 'professional' }) })).json()).firm.license_key;
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push('jsdomError: ' + e.message)); vc.on('error', e => errs.push('console.error: ' + e));
  const dom = await JSDOM.fromURL(BASE + '/', { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { w.fetch = (u, o) => fetch(new URL(u, BASE), o); w.scrollTo = () => {}; w.confirm = () => true; w.prompt = () => 'newpassword123'; } });
  const w = dom.window; await wait(800);
  const ev = c => w.eval(c), $ = s => w.document.querySelector(s);
  const toastErr = () => { const t = $('#toast'); return t && t.className === 'err' && t.style.display === 'block' ? t.textContent : null; };
  const check = (c, m) => { if (c) { pass++; console.log('  ok  ', m) } else { errs.push('FAIL ' + m); console.log('  FAIL', m) } };
  const setv = (id, v) => { $('#' + id).value = v; };
  const click = sel => { const e = $(sel); if (!e) throw new Error('no element ' + sel); e.click(); };

  check(!!$('.hero'), 'login hero renders');
  click('[data-t=act]'); await wait(50);
  setv('a_k', lic); setv('a_n', 'Ayan Khan'); setv('a_e', 'a@t.pk'); setv('a_p', 'correct-horse-9'); click('[data-a=activate]'); await wait(700);
  check(!!$('.side') && /Good (morning|afternoon|evening)/.test($('#view').textContent), 'activated & dashboard renders');
  check(/Your workspace is empty/.test($('#view').textContent), 'empty-state callout shown');
  click('[data-a=demo_seed]'); await wait(900);
  check(/Open matters/.test($('#view').textContent) && /Sample/.test($('#view').textContent), 'sample data loaded, KPIs render');
  check(/Hearings – next 14 days/.test($('#view').innerHTML), 'dashboard charts render');

  for (const v of ['matters', 'calendar', 'tasks', 'clients', 'research', 'draft', 'analyze', 'citecheck', 'judgment', 'translate', 'limitation', 'billing', 'kb', 'team', 'settings']) {
    ev(`H.nav({v:'${v}'})`); await wait(450);
    check(!toastErr() && $('#view').textContent.length > 40 && !/^Loading…$/.test($('#view').textContent.trim()), `view "${v}" renders` + (toastErr() ? ' ERR ' + toastErr() : ''));
  }
  // matter workspace
  ev(`H.nav({v:'matters'})`); await wait(400);
  const mid = ev(`MATTERS.find(m=>m.title.includes('State v. Bilal')).id`);
  ev(`openMatter('${mid}')`); await wait(700);
  check(/Case status brief/.test($('#view').textContent), 'matter workspace + AI assistant renders');
  check(!!$('a[href^="https://wa.me/"]'), 'WhatsApp reminder link generated');
  for (const t of ['hearings', 'tasks', 'billing', 'docs', 'overview']) { ev(`H.mp_tab({k:'${t}'})`); await wait(80); check($('#tabbody').innerHTML.length > 50, `matter tab "${t}"`); }
  // actions
  ev(`H.mp_tab({k:'hearings'})`); setv('h_s', 'Arguments heard. Reserved.'); setv('h_n', '2027-03-01'); click('[data-a=h_add]'); await wait(700);
  check(/Arguments heard/.test($('#tabbody').textContent) && !toastErr(), 'hearing recorded & shown in timeline');
  ev(`H.mp_tab({k:'tasks'})`); setv('t_t', 'File reply'); setv('t_d', '2027-02-01'); click('[data-a=t_add]'); await wait(600);
  check(/File reply/.test($('#tabbody').textContent), 'task added');
  ev(`H.mp_tab({k:'billing'})`); setv('tm_h', '1.5'); setv('tm_r', '10000'); setv('tm_x', 'Drafting'); click('[data-a=tm_add]'); await wait(600);
  check(/Drafting/.test($('#tabbody').textContent), 'time logged');
  setv('iv_t', '16'); click('[data-a=iv_make]'); await wait(800);
  check(/INV-\d{4}-0001/.test($('#tabbody').textContent), 'invoice created with number');
  ev(`H.mp_tab({k:'overview'})`); await wait(100); console.log('   btn:', $('[data-a=mp_ai][data-t=brief]').outerHTML.slice(0,120)); $('[data-a=mp_ai][data-t=brief]').click(); await wait(800);
  console.log('   modal:', $('#modal').className, JSON.stringify($('#modal').textContent.slice(0,80)), 'toast:', $('#toast').textContent); check(/Demo output/.test($('#modal').textContent), 'AI case brief opens in modal');
  ev('closeModal()');
  // conflicts + client
  ev(`H.nav({v:'clients'})`); await wait(400); setv('cf_q', 'Demo Bank'); click('[data-a=cf_go]'); await wait(500);
  check(/possible conflict/.test($('#cf_r').textContent), 'conflict check finds opposing party');
  // palette
  ev('H.pal()'); setv('pq', 'Bilal'); ev(`$('#pq').dispatchEvent(new Event('input'))`); await wait(700);
  check(/State v\. Bilal/.test($('#pr').textContent), 'command palette search works'); ev('closePal()');
  // billing page, calendar print data
  ev(`H.nav({v:'billing'})`); await wait(600);
  check(/INV-/.test($('#view').textContent) && /Rs /.test($('#view').textContent), 'billing page shows invoice & PKR KPIs');
  ev(`H.theme()`); check(w.document.documentElement.dataset.theme === 'dark', 'dark mode toggles');
  // analyzer render
  ev(`H.nav({v:'analyze'})`); await wait(200); setv('t_in', 'some contract'); click('[data-a=t_run]'); await wait(900);
  check(/overall: medium/.test($('#t_out').textContent), 'contract analyzer renders risk cards');
  // v2.1 extras
  ev(`H.nav({v:'matters'})`); await wait(500); ev(`H.m_view({v:'board'})`); await wait(100);
  check(/Arguments/.test($('#m_list').textContent) && !!$('.kcard'), 'kanban board groups matters by stage');
  ev(`H.m_view({v:'list'})`); check(!!$('#m_list table'), 'switch back to list view');
  ev(`typeof H.m_csv`) === 'function' && check(true, 'CSV export handler present');
  ev(`H.nav({v:'dash'})`); await wait(900);
  check(/Revenue billed/.test($('#view').textContent), 'revenue chart renders');
  $('[data-a=brief_day]').click(); await wait(900);
  check(/Demo output/.test($('#brief_out').textContent), 'daily AI briefing renders on dashboard');
  click('#tmr'); await wait(100); check(!!w.sessionStorage.getItem('wk_timer'), 'timer starts');
  w.sessionStorage.setItem('wk_timer', String(Date.now() - 50 * 60000)); click('#tmr'); await wait(700);
  check(/Log tracked time/.test($('#modal').textContent) && $('#tm_h').value === '0.75', 'timer stop opens log-time with 0.75h (50 min rounded to quarter-hour)');
  check(!!$('.av'), 'avatar shown');
  console.log(`\n${pass} ui checks passed, ${errs.length} problems`); errs.forEach(e => console.log(' !', e));
  srv.kill(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); srv.kill(); process.exit(1); });
