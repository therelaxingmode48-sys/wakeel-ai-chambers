// Curated REFERENCE INDEX of commonly used Pakistani provisions. Used to ground AI answers.
// IMPORTANT: have a Pakistani lawyer verify this list against current official texts before go-live
// (amendments, incl. recent constitutional/forum changes, may have altered provisions).
const RAW = `
Pakistan Penal Code 1860|s.302|Qatl-e-amd (intentional murder) - punishment|murder,qatl,302
Pakistan Penal Code 1860|s.324|Attempt to commit qatl-e-amd|attempt to murder,324
Pakistan Penal Code 1860|s.34|Acts by several persons in furtherance of common intention|common intention,section 34
Pakistan Penal Code 1860|s.376|Rape - punishment|rape,376
Pakistan Penal Code 1860|s.379|Theft - punishment|theft,stolen,379
Pakistan Penal Code 1860|s.395|Dacoity - punishment|dacoity,395
Pakistan Penal Code 1860|s.406|Criminal breach of trust|breach of trust,406
Pakistan Penal Code 1860|s.420|Cheating and dishonestly inducing delivery of property|cheating,fraud,420
Pakistan Penal Code 1860|ss.468, 471|Forgery for cheating; using forged document as genuine|forgery,forged,468,471
Pakistan Penal Code 1860|s.489-F|Dishonestly issuing a cheque|cheque,dishonour,489-f,489f
Pakistan Penal Code 1860|s.500|Defamation - punishment|defamation,500
Pakistan Penal Code 1860|s.506|Criminal intimidation|threat,intimidation,506
Code of Criminal Procedure 1898|s.154|FIR - information in cognizable cases|fir,first information
Code of Criminal Procedure 1898|ss.22-A, 22-B|Ex-officio Justice of the Peace - directions on FIR / police complaints|justice of the peace,22-a,fir not registered
Code of Criminal Procedure 1898|s.161|Examination of witnesses by police|161,statement
Code of Criminal Procedure 1898|s.173|Police report (challan) after investigation|challan,173
Code of Criminal Procedure 1898|s.497|Bail in non-bailable offences|bail,497,non-bailable
Code of Criminal Procedure 1898|s.498|Pre-arrest bail / bail directions (High Court, Court of Session)|pre-arrest,anticipatory,498
Code of Criminal Procedure 1898|s.561-A|Inherent powers of High Court (quashment)|quash,561-a
Code of Criminal Procedure 1898|ss.265-K, 249-A|Acquittal where no probability of conviction|265-k,249-a,acquittal
Code of Criminal Procedure 1898|s.342|Power to examine the accused|342
Code of Civil Procedure 1908|s.9|Courts to try all civil suits unless barred|jurisdiction,section 9
Code of Civil Procedure 1908|s.11|Res judicata|res judicata
Code of Civil Procedure 1908|s.12(2)|Challenge to judgment/decree obtained by fraud or misrepresentation|12(2),fraud decree
Code of Civil Procedure 1908|s.115|Revision|revision
Code of Civil Procedure 1908|s.151|Inherent powers of the court|inherent,151
Code of Civil Procedure 1908|O.VII R.11|Rejection of plaint|reject plaint,order vii,o.vii
Code of Civil Procedure 1908|O.IX R.13|Setting aside ex parte decree|ex parte,order ix,o.ix
Code of Civil Procedure 1908|O.XXXIX Rr.1-2|Temporary injunction|injunction,stay,order xxxix,o.xxxix
Code of Civil Procedure 1908|O.XXXVII|Summary suits (negotiable instruments)|summary suit,order xxxvii
Code of Civil Procedure 1908|O.VI R.17|Amendment of pleadings|amend
Qanun-e-Shahadat Order 1984|Art.17|Competence and number of witnesses (financial / future obligations)|witness,attest,article 17
Qanun-e-Shahadat Order 1984|Art.79|Proof of execution of documents required by law to be attested|attestation,attested,article 79
Qanun-e-Shahadat Order 1984|Art.117|Burden of proof|burden of proof
Qanun-e-Shahadat Order 1984|Arts.38-40|Confessions to police / in police custody|confession
Contract Act 1872|s.10|Essentials of a valid contract|contract,agreement
Contract Act 1872|s.23|Lawful consideration and object|consideration
Contract Act 1872|s.73|Compensation for breach of contract|breach,damages
Contract Act 1872|s.74|Liquidated damages / penalty|penalty,liquidated
Specific Relief Act 1877|s.12|Specific performance of contracts|specific performance,agreement to sell
Specific Relief Act 1877|s.9|Suit by person dispossessed of immovable property|dispossess
Specific Relief Act 1877|s.39|Cancellation of instruments|cancellation,cancel
Specific Relief Act 1877|s.42|Declaratory decree|declaration,declaratory
Specific Relief Act 1877|s.54|Perpetual injunction|perpetual injunction
Transfer of Property Act 1882|s.54|Sale defined|sale deed,sale
Transfer of Property Act 1882|s.52|Lis pendens|lis pendens
Transfer of Property Act 1882|s.53-A|Part performance|part performance
Transfer of Property Act 1882|s.41|Ostensible owner|ostensible
Transfer of Property Act 1882|s.122|Gift|gift
Registration Act 1908|s.17|Documents compulsorily registrable|registration,register
Limitation Act 1908|s.5|Extension of period (appeals/applications) - condonation of delay|condone,condonation,delay,section 5
Limitation Act 1908|s.12|Exclusion of time (e.g. obtaining certified copies)|certified copy,exclusion
Limitation Act 1908|s.14|Exclusion of time spent bona fide in court without jurisdiction|wrong forum,without jurisdiction
Constitution 1973|Art.9|Security of person|life,liberty
Constitution 1973|Art.10|Safeguards as to arrest and detention|arrest,detention
Constitution 1973|Art.10-A|Right to fair trial|fair trial
Constitution 1973|Art.23-24|Property rights|property rights
Constitution 1973|Art.25|Equality of citizens|equality,discrimination
Constitution 1973|Art.184(3)|Supreme Court original jurisdiction (public importance / fundamental rights)|184(3)
Constitution 1973|Art.185|Supreme Court appellate jurisdiction|leave to appeal,supreme court
Constitution 1973|Art.199|High Court writ jurisdiction|writ,199,mandamus,certiorari,habeas
Muslim Family Laws Ordinance 1961|s.7|Talaq - notice and reconciliation|talaq,divorce
Muslim Family Laws Ordinance 1961|s.9|Maintenance|maintenance,nafaqa
Family Courts Act 1964|s.5|Jurisdiction (dissolution, dower, maintenance, custody, etc.)|family court,dower,custody,khula
Family Courts Act 1964|s.10|Pre-trial reconciliation|reconciliation
Dissolution of Muslim Marriages Act 1939|s.2|Grounds for decree of dissolution|dissolution,khula,tanseekh
Guardian and Wards Act 1890|ss.7, 17|Appointment of guardian; welfare of minor paramount|guardian,welfare of the minor
Prevention of Electronic Crimes Act 2016|s.20|Offences against dignity of a natural person|cyber,online defamation,peca
Prevention of Electronic Crimes Act 2016|s.24|Cyber stalking|stalking
Control of Narcotic Substances Act 1997|s.9|Punishment (quantity-based)|narcotic,drugs,charas,heroin
Anti-Terrorism Act 1997|ss.6, 7|Terrorism - definition and punishment|terror,anti-terrorism
Negotiable Instruments Act 1881|s.118|Presumptions as to negotiable instruments|negotiable,promissory,cheque
`.trim().split('\n').map(l => { const [law, ref, title, kw] = l.split('|'); return { law, ref, title, kw: kw.split(',') }; });

exports.refs = text => {
  const t = text.toLowerCase();
  return RAW.filter(r => r.kw.some(k => t.includes(k))).slice(0, 14);
};
exports.fmt = list => list.map(r => `- ${r.law}, ${r.ref}: ${r.title}`).join('\n');
