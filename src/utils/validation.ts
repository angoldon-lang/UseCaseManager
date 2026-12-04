import { IUseCase } from '../models/UseCase';

export type FieldErrors = { [field: string]: string };

const REQUIRED_FOR_COMPLETE: Array<{ field: keyof IUseCase; label: string }> = [
  { field: 'cliente', label: 'Cliente / Ragione sociale' },
  { field: 'settore', label: 'Settore / Industry' },
  { field: 'fatturato', label: 'Fatturato cliente' },
  { field: 'localizzazione', label: 'Localizzazione geografica' },
  { field: 'nomeProgetto', label: 'Nome progetto' },
  { field: 'anno', label: 'Anno progetto' },
  { field: 'spesa', label: 'Spesa complessiva progetto' },
  { field: 'sintesi', label: 'Sintesi del progetto' },
  { field: 'esigenza', label: 'Necessità / Esigenza del cliente' },
  { field: 'soluzioneProposta', label: 'Soluzione' },
  { field: 'vendor', label: 'Vendor' },
  { field: 'tecnologie', label: 'Tecnologie / Prodotti' },
  { field: 'servizi', label: 'Servizi AD' },
  { field: 'benefici', label: 'Benefici ottenuti' },
  { field: 'kpi', label: 'KPI / Risultati misurabili' }
];

// Facoltativi anche per "Completo": Sales di riferimento e logo del cliente.
// La denominazione anonima, se manca, viene generata in automatico.

function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && isNaN(v)) ||
    (Array.isArray(v) && v.length === 0);
}

/** Errori bloccanti: validi sia per Bozza sia per Completo. */
export function validateBasic(uc: IUseCase): FieldErrors {
  const errors: FieldErrors = {};
  if (isEmpty(uc.cliente) && isEmpty(uc.nomeProgetto)) {
    errors.cliente = 'Indica almeno il cliente o il nome del progetto per salvare una bozza.';
  }
  if (uc.anno !== null && (uc.anno < 1990 || uc.anno > 2100)) {
    errors.anno = 'Inserisci un anno compreso tra 1990 e 2100.';
  }
  if (uc.spesa !== null && uc.spesa < 0) {
    errors.spesa = 'La spesa non può essere negativa.';
  }
  return errors;
}

/** Errori per lo stato "Completo": tutti i campi obbligatori devono essere compilati. */
export function validateComplete(uc: IUseCase): FieldErrors {
  const errors = validateBasic(uc);
  REQUIRED_FOR_COMPLETE.forEach(function (r) {
    if (isEmpty(uc[r.field])) {
      errors[r.field as string] = 'Campo obbligatorio per lo stato "Completo".';
    }
  });
  if (!uc.clienteCitabile && isEmpty(uc.denominazioneAnonima)) {
    // Non bloccante: verrà proposta una denominazione automatica nel PDF.
  }
  return errors;
}

export function missingRequiredLabels(uc: IUseCase): string[] {
  return REQUIRED_FOR_COMPLETE.filter(function (r) { return isEmpty(uc[r.field]); }).map(function (r) { return r.label; });
}

export function defaultAnonymousName(settore: string): string {
  const s = (settore || '').trim();
  return s ? 'Primaria azienda del settore ' + s.toLowerCase() : 'Primaria azienda cliente';
}
