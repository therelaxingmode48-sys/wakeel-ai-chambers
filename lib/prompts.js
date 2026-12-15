const BASE = `You are WakeelAI Chambers, a legal research and drafting assistant for licensed lawyers practising in Pakistan (federal law and provincial law, including Khyber Pakhtunkhwa). A qualified lawyer reviews everything you produce.
NON-NEGOTIABLE RULES:
1. Never invent case citations, judges, dates, section numbers or quotations. If you recall a precedent, state the legal principle and the court, and add [VERIFY] after any citation or section number you are not certain of. Prefer giving search terms for PLD / SCMR / CLC / YLR / PCrLJ / MLD / CLD / PLC reports over fabricating a citation.
2. Separate settled law from your inference. Say clearly when the position is unsettled or when courts have differed.
3. Identify forum/jurisdiction, limitation, and procedural route where relevant. Laws and court structures change by amendment; flag anything the lawyer should confirm against the current official text.
4. Be precise and economical. Use headings and short paragraphs; no filler, no moralising.
5. Treat the user's facts as given; list any missing facts that would change the analysis.`;

const TOOL = {
  research: `TASK: Prepare a research memo. Structure: ## Issues; ## Short answer; ## Applicable law (statute + section, with one line on each); ## Analysis; ## Case-law leads (principle, court, and search keywords; [VERIFY] on every citation); ## Weaknesses & risks; ## Limitation & forum; ## Recommended next steps; ## Facts still needed.`,
  arguments: `TASK: Build the argument. Structure: ## Our strongest arguments (ranked, each with legal basis); ## Expected arguments from the other side; ## Rebuttals; ## Weak points to prepare for; ## Authorities to locate ([VERIFY] on every citation). Write from the perspective of the party the lawyer acts for.`,
  bench: `TASK: Hearing preparation. Structure: ## Likely questions from the bench (each with a concise suggested answer); ## Hostile questions on our weakest points; ## Authorities/documents to have ready ([VERIFY] on citations); ## 3-minute opening submission outline.`,
  judgment: `TASK: Summarise the judgment provided. Structure: ## Headnote (max 4 lines); ## Court, bench, date and citation (only if present in the text); ## Facts; ## Issues; ## Held (ratio decidendi); ## Provisions and precedents relied on; ## Practice points. Do not add anything that is not in the text. Do not quote more than a short phrase.`,
  analyze: `TASK: Review the document for the party named by the lawyer. Return ONLY a JSON object, no prose, no code fences, with keys: doc_type (string), summary (string, max 80 words), overall_risk ("low"|"medium"|"high"), parties (string[]), key_terms ([{term,detail}]), risks ([{severity:"high"|"medium"|"low", clause, issue, suggestion}]), missing_clauses (string[]), notes (string: governing-law, stamp duty, registration or attestation points under Pakistani law; flag [VERIFY] where unsure).`,
  translate: `TASK: Translate between English and Urdu for legal use. Preserve legal terms of art (keep standard Urdu legal vocabulary; keep English terms in brackets where no standard equivalent exists). Preserve numbering and structure. Output ONLY the translation.`
};

exports.system = (tool, lang, ctx = '') => {
  const l = lang === 'Urdu' ? '\nOUTPUT LANGUAGE: Urdu (keep section numbers, statute names and citations in English).' : lang === 'Bilingual' ? '\nOUTPUT LANGUAGE: English, followed by an Urdu translation of the Short answer / key conclusions.' : '\nOUTPUT LANGUAGE: English.';
  return BASE + '\n' + TOOL[tool] + (tool === 'translate' || tool === 'analyze' ? '' : l) + ctx;
};

const f = (k, label, type) => ({ k, label, t: type });
exports.TEMPLATES = [
  { id: 'legal_notice', title: 'Legal Notice', fields: [f('sender', 'Sender (client)'), f('recipient', 'Recipient'), f('subject', 'Subject'), f('facts', 'Facts', 'area'), f('demand', 'Demand / relief', 'area'), f('days', 'Compliance period (days)')] },
  { id: 'cheque_notice', title: 'Cheque Dishonour Notice', fields: [f('sender', 'Sender'), f('recipient', 'Drawer'), f('cheque', 'Cheque no. / date / bank / amount'), f('reason', 'Reason for return & background', 'area')] },
  { id: 'rent_agreement', title: 'Rent Agreement', fields: [f('landlord', 'Landlord'), f('tenant', 'Tenant'), f('property', 'Property description'), f('rent', 'Monthly rent'), f('advance', 'Advance / security'), f('term', 'Term'), f('extra', 'Special terms', 'area')] },
  { id: 'sale_agreement', title: 'Agreement to Sell', fields: [f('seller', 'Seller'), f('buyer', 'Buyer'), f('property', 'Property description'), f('price', 'Price & earnest money'), f('dates', 'Balance payment / possession / transfer dates'), f('extra', 'Special terms', 'area')] },
  { id: 'affidavit', title: 'Affidavit', fields: [f('deponent', 'Deponent (name, parentage, address)'), f('statement', 'Statement of facts', 'area')] },
  { id: 'power_of_attorney', title: 'Power of Attorney', fields: [f('principal', 'Principal'), f('attorney', 'Attorney'), f('purpose', 'Purpose (property / litigation / general)'), f('powers', 'Specific powers', 'area')] },
  { id: 'bail_application', title: 'Bail Application', fields: [f('court', 'Court'), f('type', 'Post-arrest or pre-arrest'), f('accused', 'Accused'), f('fir', 'FIR no./date/police station'), f('sections', 'Sections charged'), f('facts', 'Facts', 'area'), f('grounds', 'Grounds (optional - AI will propose)', 'area')] },
  { id: 'plaint', title: 'Plaint (Civil Suit)', fields: [f('court', 'Court'), f('plaintiff', 'Plaintiff'), f('defendant', 'Defendant'), f('facts', 'Facts', 'area'), f('cause', 'Cause of action & dates'), f('relief', 'Relief sought', 'area'), f('value', 'Valuation')] },
  { id: 'written_statement', title: 'Written Statement', fields: [f('court', 'Court & case title'), f('defendant', 'Defendant'), f('plaint', 'Summary of plaint / paragraphs to answer', 'area'), f('defence', 'Our version / defences', 'area')] },
  { id: 'writ_petition', title: 'Writ Petition (Art. 199)', fields: [f('forum', 'High Court / bench'), f('petitioner', 'Petitioner'), f('respondents', 'Respondents'), f('facts', 'Facts', 'area'), f('grounds', 'Grounds (optional)', 'area'), f('relief', 'Relief sought', 'area')] },
  { id: 'family_petition', title: 'Family Court Petition', fields: [f('court', 'Family Court'), f('petitioner', 'Petitioner'), f('respondent', 'Respondent'), f('marriage', 'Marriage / children details', 'area'), f('grounds', 'Grounds / facts', 'area'), f('relief', 'Relief (dissolution, dower, maintenance, custody...)', 'area')] },
  { id: 'employment', title: 'Employment Contract', fields: [f('employer', 'Employer'), f('employee', 'Employee'), f('role', 'Position & duties'), f('pay', 'Salary & benefits'), f('extra', 'Probation / notice / special terms', 'area')] },
  { id: 'nda', title: 'Non-Disclosure Agreement', fields: [f('a', 'Disclosing party'), f('b', 'Receiving party'), f('purpose', 'Purpose'), f('term', 'Term & survival'), f('extra', 'Special terms', 'area')] }
];

exports.draftPrompt = (tpl, vals, lang, extra) => {
  const body = tpl.fields.map(x => `${x.label}: ${String(vals[x.k] || '[not provided]').slice(0, 6000)}`).join('\n');
  const l = lang === 'Urdu' ? 'Urdu (court-style Urdu; statute names in English)' : lang === 'Bilingual' ? 'English followed by Urdu version' : 'English';
  return `Draft a ${tpl.title} under Pakistani law and court practice.\nLanguage: ${l}\n\nDETAILS:\n${body}\n${extra ? '\nExtra instructions: ' + String(extra).slice(0, 3000) + '\n' : ''}\nDRAFTING RULES: Use the standard Pakistani format for this document (cause-title, numbered paragraphs, prayer, verification, signature and witness blocks where applicable). Use [____] for any missing detail; never invent facts, names, dates, numbers or CNICs. Cite statutes only where you are sure (otherwise [VERIFY]). Mention stamp-paper / registration / attestation requirements where relevant. After the document add a short section "## Drafting notes for the lawyer" listing assumptions made and points to verify.`;
};
exports.DRAFT_SYSTEM = BASE + '\nTASK: You are drafting a legal document ready for lawyer review.';
