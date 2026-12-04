import { IUseCase, SERVIZI_AD, FATTURATO_SCAGLIONI, emptyUseCase, scaglioneFromAmount } from '../models/UseCase';
import { duplicateKey } from '../utils/duplicates';
import { normalize, parseNumber } from '../utils/format';
import { missingRequiredLabels } from '../utils/validation';

/** Colonna del file CSV di importazione. */
export interface IImportColumn {
  key: string;
  header: string;
  required?: boolean;
  help: string;
  example: string;
  /** Altre intestazioni accettate (confrontate senza maiuscole, accenti e punteggiatura). */
  aliases: string[];
}

export const IMPORT_COLUMNS: IImportColumn[] = [
  { key: 'cliente', header: 'Cliente', required: true, help: 'Ragione sociale. Serve almeno uno tra Cliente e Progetto.', example: 'Acme Industries S.p.A.',
    aliases: ['cliente ragione sociale', 'ragione sociale'] },
  { key: 'settore', header: 'Settore', help: 'Settore del cliente (es. Manifatturiero, Sanità).', example: 'Manifatturiero', aliases: ['settore industry', 'industry'] },
  { key: 'fatturato', header: 'Fatturato', help: 'Scaglione: ' + FATTURATO_SCAGLIONI.map(function (s) { return s.label; }).join(' / ') + '. Si accetta anche un importo in euro.',
    example: 'Da 10 a 50 M€', aliases: ['fatturato cliente', 'fatturato scaglione', 'fatturato cliente scaglione', 'scaglione fatturato'] },
  { key: 'localizzazione', header: 'Localizzazione', help: 'Città o area geografica.', example: 'Milano', aliases: ['localizzazione geografica', 'sede'] },
  { key: 'sales', header: 'Sales di riferimento', help: 'Commerciale AD che segue il cliente (facoltativo).', example: 'Giulia Bianchi', aliases: ['sales', 'sales riferimento', 'referente sales'] },
  { key: 'nomeProgetto', header: 'Progetto', required: true, help: 'Nome del progetto. Serve almeno uno tra Cliente e Progetto.', example: 'Modernizzazione rete aziendale',
    aliases: ['nome progetto'] },
  { key: 'anno', header: 'Anno', help: 'Anno del progetto (se vuoto: anno corrente).', example: '2025', aliases: ['anno progetto'] },
  { key: 'spesa', header: 'Spesa progetto', help: 'Importo in euro (es. 120000 o 120.000,50).', example: '120000',
    aliases: ['spesa', 'spesa complessiva progetto', 'spesa progetto', 'spesa progetto eur', 'spesa complessiva progetto eur'] },
  { key: 'sintesi', header: 'Sintesi', help: 'Breve presentazione del progetto (2-3 frasi).', example: 'Rinnovo della rete su 4 stabilimenti.', aliases: ['sintesi progetto'] },
  { key: 'esigenza', header: 'Esigenza', help: 'Necessità del cliente.', example: 'Rete obsoleta, con frequenti fermi di produzione.',
    aliases: ['necessita', 'necessita esigenza del cliente', 'necessita del cliente', 'esigenza del cliente'] },
  { key: 'soluzione', header: 'Soluzione', help: 'Soluzione proposta e realizzata.', example: 'Rete campus con 220 access point e segmentazione.',
    aliases: ['soluzione proposta'] },
  { key: 'vendor', header: 'Vendor', help: 'Più valori separati da punto e virgola.', example: 'Cisco; Fortinet', aliases: [] },
  { key: 'tecnologie', header: 'Tecnologie', help: 'Più valori separati da punto e virgola.', example: 'Catalyst 9000; ISE', aliases: ['tecnologie prodotti', 'prodotti'] },
  { key: 'servizi', header: 'Servizi AD', help: 'Tra: ' + SERVIZI_AD.join(', ') + '. Più valori separati da punto e virgola.', example: 'Assessment; Installazione; Formazione',
    aliases: ['servizi'] },
  { key: 'benefici', header: 'Benefici', help: 'Benefici ottenuti dal cliente.', example: 'Meno fermi produttivi e maggiore sicurezza.', aliases: ['benefici ottenuti'] },
  { key: 'kpi', header: 'KPI', help: 'Risultati misurabili.', example: '-60% ticket di rete', aliases: ['kpi risultati misurabili', 'risultati'] },
  { key: 'stato', header: 'Stato', help: 'Bozza o Completo. Se vuoto: Completo se tutti i campi sono compilati (esclusi Sales, citabilità e denominazione anonima), altrimenti Bozza.', example: 'Completo', aliases: ['stato del caso'] },
  { key: 'citabile', header: 'Cliente citabile', help: 'Sì o No (se vuoto: No). Se No, nelle schede PDF il cliente è anonimo.', example: 'No',
    aliases: ['citabile', 'cliente citabile nella scheda'] },
  { key: 'anonimo', header: 'Denominazione anonima', help: 'Testo usato al posto del cliente nelle schede PDF (se vuoto viene proposto in automatico).',
    example: 'Primaria azienda del settore manifatturiero', aliases: ['anonimo'] }
];

// ---------------------------------------------------------------------------------------------------
// Lettura e scrittura CSV

/** Individua il separatore (`;`, `,` o tabulazione) dalla prima riga, ignorando ciò che sta tra virgolette. */
export function detectDelimiter(text: string): string {
  const counts: { [d: string]: number } = { ';': 0, ',': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (c === '\n' || c === '\r') {
        break;
      }
      if (counts[c] !== undefined) {
        counts[c]++;
      }
    }
  }
  return counts[';'] >= counts[','] && counts[';'] >= counts['\t'] && counts[';'] > 0
    ? ';'
    : counts['\t'] > counts[','] ? '\t' : ',';
}

/** Parser CSV (RFC 4180): virgolette, virgolette raddoppiate e a capo dentro le celle. */
export function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += c;
      }
    } else if (c === '"' && cell === '') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') {
        i++;
      }
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += c;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Scrive un CSV con `;`, CRLF e BOM UTF-8 (si apre correttamente in Excel italiano). Con `safe` neutralizza le formule. */
export function toCsv(rows: string[][], safe: boolean = false): string {
  const esc = function (v: string): string {
    let s = v === undefined || v === null ? '' : String(v);
    if (safe && /^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) {
      s = "'" + s;
    }
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map(function (r) { return r.map(esc).join(';'); }).join('\r\n') + '\r\n';
}

/** Modello da scaricare: intestazioni e due righe di esempio. */
export function buildTemplateCsv(): string {
  const header = IMPORT_COLUMNS.map(function (c) { return c.header; });
  const ex1 = IMPORT_COLUMNS.map(function (c) { return c.example; });
  const ex2 = IMPORT_COLUMNS.map(function (c) {
    const second: { [k: string]: string } = {
      cliente: 'Beta Logistica S.r.l.', settore: 'Trasporti e Logistica', fatturato: 'Da 2 a 10 M€', localizzazione: 'Bologna', sales: '',
      nomeProgetto: 'Migrazione server in cloud', anno: '2024', spesa: '', sintesi: '', esigenza: 'Data center a fine vita.',
      soluzione: 'Migrazione su Microsoft Azure.', vendor: 'Microsoft', tecnologie: 'Azure', servizi: 'Migrazione; Formazione', benefici: '', kpi: '',
      stato: 'Bozza', citabile: 'Sì', anonimo: ''
    };
    return second[c.key] === undefined ? '' : second[c.key];
  });
  return toCsv([header, ex1, ex2]);
}

// ---------------------------------------------------------------------------------------------------
// Analisi del file

export interface IImportRow {
  /** Numero di riga nel file (la prima riga di dati è la 2). */
  line: number;
  uc: IUseCase | null;
  errors: string[];
  warnings: string[];
  /** Esiste già un caso con stesso cliente, progetto e anno (in archivio o prima nel file). */
  duplicate: boolean;
  raw: string[];
}

export interface IImportAnalysis {
  delimiter: string;
  headers: string[];
  ignoredColumns: string[];
  /** Errore che impedisce l'importazione dell'intero file. */
  fatal: string;
  rows: IImportRow[];
}

export interface IImportContext {
  sectors: string[];
  existing: IUseCase[];
  currentYear: number;
}

const MAX_TEXT = 50000;
const MAX_ROWS = 2000;

function headerKey(h: string): string {
  return normalize(h).replace(/[^a-z0-9]+/g, ' ').trim();
}

const HEADER_INDEX: { [h: string]: string } = (function () {
  const map: { [h: string]: string } = {};
  IMPORT_COLUMNS.forEach(function (c) {
    map[headerKey(c.header)] = c.key;
    c.aliases.forEach(function (a) { map[headerKey(a)] = c.key; });
  });
  return map;
})();

function splitMulti(v: string): string[] {
  const out: string[] = [];
  v.split(/[;|\n,]/).forEach(function (p) {
    const t = p.trim();
    if (t && !out.some(function (o) { return o.toLowerCase() === t.toLowerCase(); })) {
      out.push(t);
    }
  });
  return out;
}

function yesNo(v: string): boolean | null {
  const n = normalize(v);
  if (!n) {
    return null;
  }
  if (['si', 's', 'yes', 'y', 'true', 'vero', '1', 'x'].indexOf(n) >= 0) {
    return true;
  }
  if (['no', 'n', 'false', 'falso', '0'].indexOf(n) >= 0) {
    return false;
  }
  return null;
}

/** Importo scritto all'italiana ("1.250.000,50", "120000", "€ 5 000"). */
function parseAmount(raw: string): number | null {
  const t = raw.replace(/[€\s\u00a0]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) {
    return Number(t.replace(/\./g, '').replace(',', '.'));
  }
  return parseNumber(t);
}

function resolveFatturato(v: string): { key: string; warning?: string } {
  const raw = v.trim();
  if (!raw) {
    return { key: '' };
  }
  const n = normalize(raw).replace(/[^a-z0-9>]+/g, ' ').trim();
  for (let i = 0; i < FATTURATO_SCAGLIONI.length; i++) {
    const s = FATTURATO_SCAGLIONI[i];
    if (n === normalize(s.key).replace(/[^a-z0-9>]+/g, ' ').trim() || n === normalize(s.label).replace(/[^a-z0-9>]+/g, ' ').trim()) {
      return { key: s.key };
    }
  }
  const amount = parseAmount(raw);
  if (amount !== null) {
    return { key: scaglioneFromAmount(amount) };
  }
  return { key: '', warning: 'Fatturato "' + raw + '" non riconosciuto: lasciato vuoto.' };
}

/** Analizza il testo di un file CSV e prepara i casi da importare, con errori e avvisi per ogni riga. */
export function analyzeCsv(text: string, ctx: IImportContext): IImportAnalysis {
  const delimiter = detectDelimiter(text);
  const table = parseCsv(text, delimiter).filter(function (r) { return r.some(function (c) { return c.trim() !== ''; }); });
  const result: IImportAnalysis = { delimiter: delimiter, headers: [], ignoredColumns: [], fatal: '', rows: [] };
  if (table.length === 0) {
    result.fatal = 'Il file è vuoto.';
    return result;
  }
  const headers = table[0].map(function (h) { return h.trim(); });
  result.headers = headers;
  const columns: Array<string | null> = headers.map(function (h) {
    const key = HEADER_INDEX[headerKey(h)];
    if (!key && h) {
      result.ignoredColumns.push(h);
    }
    return key || null;
  });
  if (columns.indexOf('cliente') < 0 && columns.indexOf('nomeProgetto') < 0) {
    result.fatal = 'Non trovo le colonne "Cliente" e "Progetto": controlla che la prima riga contenga le intestazioni del modello.';
    return result;
  }
  if (table.length - 1 > MAX_ROWS) {
    result.fatal = 'Il file contiene più di ' + MAX_ROWS + ' righe: dividilo in più file.';
    return result;
  }

  const seen: { [k: string]: boolean } = {};
  ctx.existing.forEach(function (e) { seen[duplicateKey(e)] = true; });
  const sectorNorm = ctx.sectors.map(normalize);

  for (let r = 1; r < table.length; r++) {
    const raw = table[r];
    const row: IImportRow = { line: r + 1, uc: null, errors: [], warnings: [], duplicate: false, raw: raw };
    const v: { [k: string]: string } = {};
    columns.forEach(function (key, i) {
      if (key) {
        v[key] = (raw[i] === undefined ? '' : raw[i]).trim();
      }
    });
    const get = function (k: string): string { return v[k] || ''; };

    const uc = emptyUseCase();
    uc.cliente = get('cliente');
    uc.nomeProgetto = get('nomeProgetto');
    if (!uc.cliente && !uc.nomeProgetto) {
      row.errors.push('Mancano sia il cliente sia il progetto.');
    }

    uc.settore = get('settore');
    if (uc.settore && sectorNorm.indexOf(normalize(uc.settore)) < 0) {
      row.warnings.push('Settore "' + uc.settore + '" non presente nell\'elenco dei settori.');
    } else if (uc.settore) {
      uc.settore = ctx.sectors[sectorNorm.indexOf(normalize(uc.settore))];
    }

    const fat = resolveFatturato(get('fatturato'));
    uc.fatturato = fat.key;
    if (fat.warning) {
      row.warnings.push(fat.warning);
    }
    uc.localizzazione = get('localizzazione');
    uc.salesRiferimento = get('sales');

    if (get('anno')) {
      const y = parseNumber(get('anno'));
      if (y === null || Math.floor(y) !== y || y < 1990 || y > 2100) {
        row.errors.push('Anno "' + get('anno') + '" non valido (1990-2100).');
      } else {
        uc.anno = y;
      }
    } else {
      uc.anno = ctx.currentYear;
    }
    if (get('spesa')) {
      const s = parseAmount(get('spesa'));
      if (s === null || s < 0) {
        row.errors.push('Spesa "' + get('spesa') + '" non valida.');
      } else {
        uc.spesa = s;
      }
    }

    uc.sintesi = get('sintesi');
    uc.esigenza = get('esigenza');
    uc.soluzioneProposta = get('soluzione');
    uc.benefici = get('benefici');
    uc.kpi = get('kpi');
    uc.vendor = splitMulti(get('vendor'));
    uc.tecnologie = splitMulti(get('tecnologie'));

    const unknownServices: string[] = [];
    splitMulti(get('servizi')).forEach(function (s) {
      const idx = SERVIZI_AD.map(normalize).indexOf(normalize(s));
      if (idx < 0) {
        unknownServices.push(s);
      } else if (uc.servizi.indexOf(SERVIZI_AD[idx]) < 0) {
        uc.servizi.push(SERVIZI_AD[idx]);
      }
    });
    if (unknownServices.length) {
      row.warnings.push('Servizi non riconosciuti e ignorati: ' + unknownServices.join(', ') + '.');
    }

    ['sintesi', 'esigenza', 'soluzioneProposta', 'benefici', 'kpi'].forEach(function (f) {
      if (((uc as any)[f] as string).length > MAX_TEXT) {
        row.errors.push('Il testo di "' + f + '" supera i ' + MAX_TEXT + ' caratteri.');
      }
    });

    const cit = yesNo(get('citabile'));
    if (get('citabile') && cit === null) {
      row.warnings.push('"Cliente citabile" = "' + get('citabile') + '" non riconosciuto: impostato a No.');
    }
    uc.clienteCitabile = cit === true;
    uc.denominazioneAnonima = get('anonimo');

    const missing = missingRequiredLabels(uc);
    const requested = normalize(get('stato'));
    if (requested === 'completo') {
      uc.stato = missing.length ? 'Bozza' : 'Completo';
      if (missing.length) {
        row.warnings.push('Importato come Bozza: mancano ' + missing.join(', ') + '.');
      }
    } else if (requested === 'bozza') {
      uc.stato = 'Bozza';
    } else {
      if (requested) {
        row.warnings.push('Stato "' + get('stato') + '" non riconosciuto.');
      }
      uc.stato = missing.length ? 'Bozza' : 'Completo';
    }

    if (row.errors.length === 0) {
      row.uc = uc;
      if (uc.cliente && uc.nomeProgetto) {
        const k = duplicateKey(uc);
        if (seen[k]) {
          row.duplicate = true;
          row.warnings.push('Duplicato: esiste già un caso con stesso cliente, progetto e anno.');
        }
        seen[k] = true;
      }
    }
    result.rows.push(row);
  }
  if (result.rows.length === 0) {
    result.fatal = 'Il file contiene solo le intestazioni: nessun caso da importare.';
  }
  return result;
}

/** Decodifica i byte di un file: UTF-8 e, se non valido, Windows-1252 (CSV salvati da Excel). */
export function decodeCsvBytes(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (e) {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Righe scartate (errori e, se richiesto, duplicati) in un CSV con l'esito in coda. */
export function buildRejectsCsv(analysis: IImportAnalysis, includeDuplicates: boolean): string {
  const rows: string[][] = [analysis.headers.concat(['Esito'])];
  analysis.rows.forEach(function (r) {
    if (r.errors.length || (includeDuplicates && r.duplicate)) {
      rows.push(r.raw.concat([r.errors.length ? 'Errore: ' + r.errors.join(' ') : 'Duplicato: non importato']));
    }
  });
  return toCsv(rows, true);
}
