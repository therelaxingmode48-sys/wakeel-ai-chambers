# WakeelAI Chambers — firm licensing edition

A multi-tenant legal workspace you license to Pakistani law firms. Each firm gets an isolated workspace: seats, letterhead, knowledge base, matters and audit trail. You control licenses from a private vendor console.

## What firms get
| Tool | Plans |
|---|---|
| Research memos grounded on a curated Pakistani provision index + the firm's own KB, with follow-ups | all |
| Drafting Studio: 13 templates (legal/cheque notices, rent & sale agreements, affidavit, POA, bail, plaint, written statement, writ, family petition, employment, NDA), English/Urdu/bilingual, Word export with firm letterhead | all |
| Urdu <-> English legal translation | all |
| Limitation calculator (deterministic, no AI) | all |
| Matters, hearing diary, saved-work library | all |
| Argument builder (both sides) + hearing/bench prep | Professional+ |
| Contract analyzer (risk cards, missing clauses, text/PDF upload) | Professional+ |
| Judgment summarizer | Professional+ |
| Firm Knowledge Base (full-text search, auto-used in research) | Professional+ |
| Audit log (never stores client content) | Professional+ |

## Licensing flow
1. Open `/#vendor`, enter `VENDOR_KEY`, issue a license (plan, seats, AI calls/month, expiry) -> you get a key like `WKL-XXXX-XXXX-XXXX`.
2. Firm owner opens the site -> **Activate license** -> creates their own owner account, then adds staff up to the seat limit.
3. Suspend, expire or change plan in the console; it applies on the next request.

## Deploy
1. **Supabase**: new project -> SQL Editor -> run `supabase/schema.sql` (RLS on, no policies: anon key can access nothing).
2. **Vercel**: import as a **private** repo; set env vars from `.env.example`.
3. Visit `https://your-app.vercel.app/#vendor` and issue the first license.
4. Local: `cp .env.example .env && node dev.js`. Without Supabase vars it runs in demo mode (in-memory). `AI_PROVIDER=mock` gives canned AI output. `npm test` runs 27 end-to-end checks (tenant isolation, plan gating, seats, quota, suspend/expiry).

## Before you sell this
1. Have a Pakistani lawyer verify `lib/statutes.js` and the limitation periods (`LIM` in `public/index.html`) against current official texts. Amendments and forum changes can invalidate entries.
2. Use a strong model in `AI_MODEL`. Small/free models fabricate citations.
3. Get licence terms drafted: no legal-advice claim, lawyer remains responsible, liability cap, data-processing terms.
4. Tell firms which AI provider sees their text; choose zero-retention terms and put it in the contract.
5. Rotate secrets from the old prototype: its public repo contains a default admin password and its Supabase tables allow all access via the anon key.

## Known limits
No case-law database (AI gives principles + search leads, never verified citations). No scanned-PDF OCR, DOCX upload, true .docx output (exports Word-compatible .doc), streaming, reminders, payments, SSO. Rate limiting is in-memory (use Redis/Upstash at scale).
