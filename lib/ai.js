// Provider-agnostic AI call. AI_PROVIDER = anthropic | openai (any OpenAI-compatible endpoint) | mock
const P = () => process.env.AI_PROVIDER || 'openai';
const fail = (s, m) => Object.assign(new Error(m), { status: s });
const hint = c => ({ 401: 'AI key rejected. Check AI_API_KEY in Vercel (no quotes or spaces).', 402: 'AI provider account has no credit. Top up your OpenRouter balance.', 404: 'AI model not found. Check AI_MODEL is the exact model ID from openrouter.ai/models.', 429: 'AI provider is rate-limiting this model. Wait a minute or switch to a paid model.' }[c] || 'AI provider error (' + c + ')');
exports.configured = () => P() === 'mock' || !!(process.env.AI_API_KEY && process.env.AI_MODEL);
exports.complete = async (system, messages, { max = 3000 } = {}) => {
  if (P() === 'mock') return mock(system, messages);
  const key = process.env.AI_API_KEY, model = process.env.AI_MODEL;
  if (!key || !model) throw fail(503, 'AI is not configured: set AI_API_KEY and AI_MODEL in Vercel, then redeploy.');
  let r, j;
  if (P() === 'anthropic') {
    r = await fetch((process.env.AI_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: max, system, messages }) });
    j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error('AI error', r.status, JSON.stringify(j).slice(0, 300)); throw fail(502, hint(r.status)); }
    return (j.content || []).map(x => x.text || '').join('');
  }
  r = await fetch((process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1') + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify({ model, max_tokens: max, temperature: 0.2, messages: [{ role: 'system', content: system }, ...messages] }) });
  j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { console.error('AI error', r.status, JSON.stringify(j).slice(0, 300)); throw fail(502, hint(r.status)); }
  return j.choices?.[0]?.message?.content || '';
};
function mock(system, messages) {
  const last = messages[messages.length - 1].content.slice(0, 160).replace(/\n/g, ' ');
  if (/Return ONLY a JSON object/.test(system)) return JSON.stringify({ doc_type: 'Mock agreement', summary: 'Mock analysis for demo mode.', overall_risk: 'medium', parties: ['Party A', 'Party B'], key_terms: [{ term: 'Term', detail: '12 months' }], risks: [{ severity: 'high', clause: 'Termination', issue: 'One-sided termination right', suggestion: 'Make termination mutual with 30 days notice.' }], missing_clauses: ['Dispute resolution / arbitration'], notes: 'Demo output.' });
  return `## Demo output (mock AI)\n\nThis is a placeholder because AI_PROVIDER=mock.\n\n- Request preview: ${last}\n- Reference index attached: ${/REFERENCE INDEX/.test(system) ? 'yes' : 'no'}\n- Firm KB attached: ${/FIRM KNOWLEDGE BASE/.test(system) ? 'yes' : 'no'}\n\n**Note:** Connect a real model to get real work. [VERIFY]`;
}
