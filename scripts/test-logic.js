/* Test della logica pura (PDF, Excel, duplicati, anonimizzazione). Uso: npm run test:logic */
const { execSync } = require('child_process');
const path = require('path');
const assert = require('assert');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
execSync('npx tsc -p scripts/tsconfig.test.json', { cwd: root, stdio: 'inherit' });

if (process.argv.indexOf('--write-template') >= 0) {
  fs.writeFileSync(path.join(root, 'docs', 'modello-import-casi.csv'), require(path.join(root, 'temp', 'test', 'services', 'CsvImport.js')).buildTemplateCsv());
  console.log('docs/modello-import-casi.csv aggiornato');
  process.exit(0);
}

const out = path.join(root, 'temp', 'test');
const pdf = require(path.join(out, 'services', 'PdfService.js'));
const excel = require(path.join(out, 'services', 'ExcelService.js'));
const dup = require(path.join(out, 'utils', 'duplicates.js'));
const csv = require(path.join(out, 'services', 'CsvImport.js'));
const val = require(path.join(out, 'utils', 'validation.js'));
const PdfPrinter = require(path.join(root, 'node_modules', 'pdfmake', 'src', 'printer.js'));
const vfs = require(path.join(root, 'node_modules', 'pdfmake', 'build', 'vfs_fonts.js'));

const font = (n) => Buffer.from(vfs[n], 'base64');
const printer = new PdfPrinter({
  Roboto: { normal: font('Roboto-Regular.ttf'), bold: font('Roboto-Medium.ttf'), italics: font('Roboto-Italic.ttf'), bolditalics: font('Roboto-MediumItalic.ttf') }
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const long = (n) => Array(n).fill('Lorem ipsum dolor sit amet consectetur.').join(' ');

function base(extra) {
  return Object.assign({
    id: 42, cliente: 'Acme Industries S.p.A.', settore: 'Manifatturiero', fatturato: '10-50M', salesRiferimento: 'Giulia Bianchi', compilazioneAI: false, appuntiAI: '', localizzazione: 'Milano',
    nomeProgetto: 'Migrazione ERP', anno: 2025, spesa: 120000, sintesi: 'Sintesi breve.', esigenza: 'Esigenza di Acme Industries.',
    soluzioneProposta: 'Proposta', vendor: ['SAP', 'Microsoft'], tecnologie: ['S/4HANA'],
    servizi: ['Assessment', 'Migrazione', 'Formazione'], benefici: 'Meno costi', kpi: '-30% tempi', stato: 'Completo',
    clienteCitabile: false, denominazioneAnonima: '', logoClienteUrl: '/x/logo.png', logoUtilizzabile: true,
    modified: '2026-03-01T10:00:00Z'
  }, extra || {});
}

async function render(uc, texts, opts) {
  const tracker = pdf.newTracker();
  const input = { uc, options: Object.assign({ includeFatturato: false, includeSpesa: false, texts: texts || pdf.defaultTexts(uc) }, opts || {}), adLogo: PNG, clientLogo: PNG };
  const def = pdf.buildDocDefinition(input, tracker);
  const doc = printer.createPdfKitDocument(def);
  const chunks = [];
  await new Promise((res) => { doc.on('data', (c) => chunks.push(c)); doc.on('end', res); doc.end(); });
  return { buf: Buffer.concat(chunks), tracker, def };
}

(async () => {
  // 1. Cliente non citabile: nessun nome/logo reale nel PDF e nel nome file
  let uc = base();
  let texts = pdf.defaultTexts(uc);
  assert.strictEqual(texts.denominazione, 'Primaria azienda del settore manifatturiero');
  assert.deepStrictEqual(pdf.findIdentifyingReferences(uc, texts), ['esigenza']);
  texts = pdf.anonymizeTexts(uc, texts);
  assert.ok(texts.esigenza.indexOf('Acme') < 0, 'anonimizzazione');
  assert.deepStrictEqual(pdf.findIdentifyingReferences(uc, texts), []);
  const fn = pdf.buildFileName(uc);
  assert.ok(!/acme|erp|migrazione/i.test(fn), 'nome file anonimo: ' + fn);
  let r = await render(uc, texts);
  assert.ok(r.buf.length > 1000);
  assert.ok(!('clientLogo' in r.def.images), 'logo cliente omesso se non citabile');
  assert.ok(JSON.stringify(r.def.content).indexOf('Acme') < 0, 'nome cliente omesso');
  assert.ok(!/Acme/.test(r.def.info.title));
  assert.strictEqual(r.tracker.pageCount, 1);
  assert.deepStrictEqual(pdf.overflowSectionsOf(r.tracker), []);

  // 2. Citabile con logo / senza logo utilizzabile
  uc = base({ clienteCitabile: true });
  r = await render(uc);
  assert.ok('clientLogo' in r.def.images && 'adLogo' in r.def.images);
  assert.ok(JSON.stringify(r.def.content).indexOf('Acme Industries S.p.A.') >= 0);
  assert.ok(/acme/.test(pdf.buildFileName(uc)));
  r = await render(base({ clienteCitabile: true, logoUtilizzabile: false }));
  assert.ok(!('clientLogo' in r.def.images));
  assert.ok(JSON.stringify(r.def.content).indexOf('Acme Industries S.p.A.') >= 0);

  // 3. Fatturato e spesa esclusi di default, inclusi su richiesta
  r = await render(base({ clienteCitabile: true }));
  assert.ok(JSON.stringify(r.def.content).indexOf('Fatturato cliente') < 0);
  r = await render(base({ clienteCitabile: true }), null, { includeFatturato: true, includeSpesa: true });
  const s = JSON.stringify(r.def.content);
  assert.ok(s.indexOf('Fatturato cliente') >= 0 && s.indexOf('Da 10 a 50 M€') >= 0 && s.indexOf('Spesa progetto') >= 0);
  assert.ok(s.indexOf('Giulia Bianchi') < 0, 'il sales di riferimento non compare nella scheda PDF');

  // 4. Overflow: testi lunghi => più pagine e sezioni segnalate, senza tagliare il testo
  uc = base({ clienteCitabile: true, esigenza: long(40), soluzioneProposta: long(80), benefici: long(30) });
  r = await render(uc);
  assert.ok(r.tracker.pageCount >= 2, 'pagine: ' + r.tracker.pageCount);
  const over = pdf.overflowSectionsOf(r.tracker);
  assert.ok(over.length >= 1, 'sezioni in overflow: ' + over);
  assert.ok(JSON.stringify(r.def.content).indexOf(long(30)) >= 0, 'testo non tagliato');

  // 5. Duplicati e validazione
  const a = base({ id: 1 }), b = base({ id: 2, cliente: ' ACME industries s.p.a. ', nomeProgetto: 'migrazione erp' });
  assert.deepStrictEqual(Object.values(dup.findDuplicateGroups([a, b]))[0], [1, 2]);
  assert.strictEqual(dup.findDuplicatesOf(a, [a, b]).length, 1);
  assert.ok(Object.keys(val.validateComplete(Object.assign({}, a, { esigenza: '' }))).indexOf('esigenza') >= 0);
  assert.strictEqual(Object.keys(val.validateBasic(Object.assign({}, a, { esigenza: '', benefici: '' }))).length, 0);
  // tutti i campi (tranne Sales, logo e denominazione anonima) sono obbligatori per Completo
  const required = ['cliente', 'settore', 'fatturato', 'localizzazione', 'nomeProgetto', 'anno', 'spesa', 'sintesi', 'esigenza', 'soluzioneProposta', 'vendor', 'tecnologie', 'servizi', 'benefici', 'kpi'];
  assert.deepStrictEqual(Object.keys(val.validateComplete(a)), [], 'il caso completo di prova è valido');
  required.forEach((f) => {
    const empty = Array.isArray(a[f]) ? [] : (typeof a[f] === 'number' ? null : '');
    assert.ok(val.validateComplete(Object.assign({}, a, { [f]: empty }))[f], 'campo obbligatorio non verificato: ' + f);
  });
  assert.strictEqual(Object.keys(val.validateComplete(Object.assign({}, a, { salesRiferimento: '', logoClienteUrl: '', denominazioneAnonima: '' }))).length, 0, 'sales, logo e denominazione restano facoltativi');

  // 6. Excel: formattazione, testi come stringhe, separatori ";"
  const items = [base({ id: 1, cliente: '=SUM(A1:A2)', esigenza: '+cmd|calc\nriga2', vendor: ['A', 'B'], created: '2026-01-02T09:00:00Z', autore: 'Mario Rossi' }), base({ id: 2 })];
  const blob = await excel.buildWorkbookBlob(items);
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await blob.arrayBuffer()));
  const ws = wb.worksheets[0];
  assert.strictEqual(ws.rowCount, 3);
  assert.strictEqual(ws.views[0].state, 'frozen');
  assert.strictEqual(ws.views[0].ySplit, 1);
  assert.strictEqual(ws.views[0].showGridLines, true);
  assert.strictEqual(ws.getRow(1).getCell(1).fill.fgColor.argb, 'FF0073C7');
  const col = (name) => {
    const idx = ws.getRow(1).values.indexOf(name);
    assert.ok(idx > 0, 'colonna mancante: ' + name);
    return idx;
  };
  const cell = (name) => ws.getRow(2).getCell(col(name));
  assert.strictEqual(cell('Cliente / Ragione sociale').value, '=SUM(A1:A2)');
  assert.strictEqual(typeof cell('Cliente / Ragione sociale').value, 'string');
  assert.strictEqual(cell('Necessità / Esigenza del cliente').alignment.wrapText, true);
  assert.strictEqual(cell('Vendor').value, 'A; B');
  assert.strictEqual(cell('Spesa complessiva progetto (€)').numFmt, '#,##0.00 "€"');
  assert.strictEqual(cell('Cliente / Ragione sociale').numFmt, '@');
  assert.ok(cell('Data di creazione').value instanceof Date);
  assert.strictEqual(cell('Cliente citabile nella scheda').value, 'No');
  assert.strictEqual(cell('Fatturato cliente (scaglione)').value, 'Da 10 a 50 M€');
  assert.strictEqual(cell('Sales di riferimento').value, 'Giulia Bianchi');
  assert.strictEqual(cell('Testi elaborati con AI').value, 'No');
  // 7. Importazione CSV
  const ctx = { sectors: ['Manifatturiero', 'Sanità', 'Retail e GDO'], existing: [], currentYear: 2026 };
  // modello: si rilegge senza errori e coincide con il file pubblicato in docs/
  const tpl = csv.buildTemplateCsv();
  assert.strictEqual(tpl.charCodeAt(0), 0xfeff, 'BOM UTF-8 per Excel');
  const tplA = csv.analyzeCsv(tpl, ctx);
  assert.strictEqual(tplA.fatal, '');
  assert.strictEqual(tplA.rows.length, 2);
  assert.ok(tplA.rows.every((r) => r.errors.length === 0 && r.uc), 'righe del modello valide');
  assert.deepStrictEqual(tplA.ignoredColumns, []);
  assert.strictEqual(tplA.rows[0].uc.fatturato, '10-50M');
  assert.strictEqual(tplA.rows[0].uc.stato, 'Completo');
  assert.deepStrictEqual(tplA.rows[0].uc.servizi, ['Assessment', 'Installazione', 'Formazione']);
  assert.strictEqual(tplA.rows[1].uc.stato, 'Bozza');
  assert.strictEqual(tplA.rows[1].uc.clienteCitabile, true);
  const published = fs.readFileSync(path.join(root, 'docs', 'modello-import-casi.csv'), 'utf8');
  assert.strictEqual(published, tpl, 'docs/modello-import-casi.csv non è aggiornato: rigenerarlo con "node scripts/test-logic.js --write-template"');

  // parser: virgolette, a capo e separatori dentro le celle, righe vuote, CRLF
  const tricky = 'Cliente;Progetto;Esigenza;Vendor\r\n"Rossi; Bianchi";"Progetto ""X""";"riga1\nriga2";"Cisco, Dell | HP"\r\n\r\n;Solo progetto;;\r\n';
  const t = csv.analyzeCsv(tricky, ctx);
  assert.strictEqual(t.delimiter, ';');
  assert.strictEqual(t.rows.length, 2);
  assert.strictEqual(t.rows[0].uc.cliente, 'Rossi; Bianchi');
  assert.strictEqual(t.rows[0].uc.nomeProgetto, 'Progetto "X"');
  assert.strictEqual(t.rows[0].uc.esigenza, 'riga1\nriga2');
  assert.deepStrictEqual(t.rows[0].uc.vendor, ['Cisco', 'Dell', 'HP']);
  assert.strictEqual(t.rows[1].uc.cliente, '');
  assert.strictEqual(csv.analyzeCsv('Cliente,Progetto\nA,B', ctx).delimiter, ',');
  assert.strictEqual(csv.analyzeCsv('Cliente\tProgetto\nA\tB', ctx).delimiter, '\t');

  // intestazioni dell'export Excel e alias; colonne sconosciute ignorate
  const exported = 'Cliente / Ragione sociale;Settore / Industry;Fatturato cliente (scaglione);Nome progetto;Anno progetto;Spesa complessiva progetto (€);Necessità / Esigenza del cliente;Soluzione implementata;Servizi AD;Colonna strana\n'
    + 'Acme;sanita;Oltre 1 Mld€;ERP;2025;"1.250.000,50 €";Serve ERP;vecchio testo;"assessment; Formazione; Inventato";x';
  const e = csv.analyzeCsv(exported, ctx);
  assert.strictEqual(e.fatal, '');
  assert.deepStrictEqual(e.ignoredColumns.slice().sort(), ['Colonna strana', 'Soluzione implementata'].sort());
  const eu = e.rows[0].uc;
  assert.strictEqual(eu.settore, 'Sanità', "settore riallineato all'elenco");
  assert.strictEqual(eu.fatturato, '>1Mld');
  assert.strictEqual(eu.spesa, 1250000.5);
  assert.strictEqual(eu.anno, 2025);
  assert.deepStrictEqual(eu.servizi, ['Assessment', 'Formazione']);
  assert.ok(e.rows[0].warnings.some((w) => /Inventato/.test(w)), 'servizio sconosciuto segnalato');

  // fatturato: scaglione per chiave, per etichetta, per importo; non riconosciuto -> avviso
  const fat = (v) => csv.analyzeCsv('Cliente;Fatturato\nA;' + v, ctx).rows[0];
  assert.strictEqual(fat('2-10M').uc.fatturato, '2-10M');
  assert.strictEqual(fat('Da 50 a 250 M€').uc.fatturato, '50-250M');
  assert.strictEqual(fat('1.500.000').uc.fatturato, '0-2M');
  assert.strictEqual(fat('300000000').uc.fatturato, '250M-1Mld');
  assert.strictEqual(fat('boh').uc.fatturato, '');
  assert.ok(fat('boh').warnings.length === 1);

  // errori di riga e stato automatico
  const errs = csv.analyzeCsv('Cliente;Progetto;Anno;Spesa;Stato;Cliente citabile\n;;2025;;;\nA;P;1800;;;\nA;P;2025;abc;;\nB;Q;2024;100;Completo;forse\nC;R;;;;sì', ctx);
  assert.strictEqual(errs.rows[0].errors.length, 1);
  assert.ok(/Anno/.test(errs.rows[1].errors[0]));
  assert.ok(/Spesa/.test(errs.rows[2].errors[0]));
  assert.strictEqual(errs.rows[3].uc.stato, 'Bozza', 'Completo senza campi obbligatori diventa Bozza');
  assert.ok(errs.rows[3].warnings.some((w) => /Bozza/.test(w)) && errs.rows[3].warnings.some((w) => /citabile/i.test(w)));
  assert.strictEqual(errs.rows[3].uc.clienteCitabile, false);
  assert.strictEqual(errs.rows[4].uc.anno, 2026, 'anno vuoto = anno corrente');
  assert.strictEqual(errs.rows[4].uc.clienteCitabile, true);
  const fullRow = csv.analyzeCsv('Cliente;Settore;Fatturato;Localizzazione;Progetto;Anno;Spesa progetto;Sintesi;Esigenza;Soluzione;Vendor;Tecnologie;Servizi AD;Benefici;KPI\nA;Sanità;2-10M;Roma;P;2025;1000;si;e;s;V;T;Assessment;b;k', ctx).rows[0];
  assert.strictEqual(fullRow.uc.stato, 'Completo', 'stato automatico se tutti i campi obbligatori ci sono');
  const partial = csv.analyzeCsv('Cliente;Settore;Progetto;Anno;Esigenza;Soluzione;Benefici\nA;Sanità;P;2025;e;s;b', ctx).rows[0].uc;
  assert.strictEqual(partial.stato, 'Bozza', 'ora servono tutti i campi per Completo');

  // duplicati: già in archivio e dentro lo stesso file
  const existingCases = [base({ id: 1, cliente: 'Acme', nomeProgetto: 'ERP', anno: 2025 })];
  const dd = csv.analyzeCsv('Cliente;Progetto;Anno\nacme;erp;2025\nNuovo;X;2025\nNuovo;x;2025', Object.assign({}, ctx, { existing: existingCases }));
  assert.deepStrictEqual(dd.rows.map((r) => r.duplicate), [true, false, true]);

  // errori fatali
  assert.ok(csv.analyzeCsv('', ctx).fatal);
  assert.ok(csv.analyzeCsv('Colonna1;Colonna2\n1;2', ctx).fatal);
  assert.ok(csv.analyzeCsv('Cliente;Progetto\n', ctx).fatal);

  // codifica: UTF-8 e Windows-1252 (CSV di Excel)
  assert.strictEqual(csv.decodeCsvBytes(Buffer.from('Sanità €', 'utf8')), 'Sanità €');
  assert.strictEqual(csv.decodeCsvBytes(Buffer.from([0x53, 0x61, 0x6e, 0x69, 0x74, 0xe0, 0x20, 0x80])), 'Sanità €');

  // righe scartate: le formule vengono neutralizzate
  const rej = csv.analyzeCsv('Cliente;Progetto;Anno\n=CMD();P;1800\nOk;P;2025', ctx);
  const rejCsv = csv.buildRejectsCsv(rej, false);
  assert.ok(rejCsv.indexOf("'=CMD()") >= 0 && rejCsv.indexOf('Errore') > 0 && rejCsv.indexOf('Ok;P') < 0);
  const rt = csv.parseCsv(csv.toCsv([['a;b', 'c"d', 'e\nf', '']]), ';');
  assert.deepStrictEqual(rt, [['a;b', 'c"d', 'e\nf', '']]);

  console.log('OK: tutti i test di logica superati (pagine overflow: ' + r.tracker.pageCount + ', sezioni: ' + over.join(', ') + ')');
})().catch((e) => { console.error('FALLITO:', e); process.exit(1); });
