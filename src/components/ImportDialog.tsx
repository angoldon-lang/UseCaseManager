import * as React from 'react';
import {
  Modal, IconButton, PrimaryButton, DefaultButton, Checkbox, MessageBar, MessageBarType, Spinner, SpinnerSize
} from '@fluentui/react';
import styles from './UseCaseArchive.module.scss';
import { IUseCase } from '../models/UseCase';
import { IUseCaseStore } from '../services/contracts';
import {
  IImportAnalysis, IMPORT_COLUMNS, analyzeCsv, decodeCsvBytes, buildTemplateCsv, buildRejectsCsv
} from '../services/CsvImport';
import { downloadBlob } from '../utils/format';

export interface IImportDialogProps {
  sectors: string[];
  existing: IUseCase[];
  store: IUseCaseStore;
  onDismiss: () => void;
  /** Chiamata dopo un'importazione riuscita (per ricaricare l'elenco). */
  onImported: (count: number) => void;
  notify: (type: MessageBarType, text: string) => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const PREVIEW_ROWS = 100;
const CSV_MIME = 'text/csv;charset=utf-8';

export const ImportDialog: React.FC<IImportDialogProps> = function (props) {
  const [fileName, setFileName] = React.useState('');
  const [analysis, setAnalysis] = React.useState<IImportAnalysis | null>(null);
  const [skipDuplicates, setSkipDuplicates] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [done, setDone] = React.useState<{ imported: number; failed: number } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const downloadTemplate = function (): void {
    downloadBlob(new Blob([buildTemplateCsv()], { type: CSV_MIME }), 'modello-import-casi.csv');
  };

  const onFile = function (e: React.ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setError('');
    setDone(null);
    if (file.size > MAX_FILE_BYTES) {
      setError('Il file supera i 5 MB: dividilo in più file.');
      return;
    }
    file.arrayBuffer().then(function (bytes) {
      setFileName(file.name);
      setAnalysis(analyzeCsv(decodeCsvBytes(bytes), { sectors: props.sectors, existing: props.existing, currentYear: new Date().getFullYear() }));
    }).catch(function () { setError('Impossibile leggere il file selezionato.'); });
  };

  const rows = analysis ? analysis.rows : [];
  const valid = rows.filter(function (r) { return !!r.uc; });
  const duplicates = rows.filter(function (r) { return !!r.uc && r.duplicate; });
  const failed = rows.filter(function (r) { return r.errors.length > 0; });
  const toImport = valid.filter(function (r) { return !(skipDuplicates && r.duplicate); });
  const withWarnings = rows.filter(function (r) { return !!r.uc && r.warnings.length > 0 && !r.duplicate; });

  const runImport = async function (): Promise<void> {
    setBusy(true);
    setError('');
    try {
      const items = toImport.map(function (r) { return r.uc as IUseCase; });
      const outcome = await props.store.importMany(items);
      setDone({ imported: outcome.imported, failed: outcome.errors.length });
      props.onImported(outcome.imported);
      props.notify(MessageBarType.success, 'Importati ' + outcome.imported + ' casi.');
      if (outcome.errors.length) {
        setError('Il server ha rifiutato ' + outcome.errors.length + ' righe: ' + outcome.errors.slice(0, 3).map(function (x) { return x.message; }).join(' '));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const downloadRejects = function (): void {
    if (analysis) {
      downloadBlob(new Blob([buildRejectsCsv(analysis, skipDuplicates)], { type: CSV_MIME }), 'righe-scartate.csv');
    }
  };

  return (
    <Modal isOpen={true} onDismiss={props.onDismiss} isBlocking={busy}
      styles={{ main: { width: 'min(1100px, 96vw)', maxWidth: '96vw', maxHeight: '94vh' }, scrollableContent: { overflow: 'auto' } }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 24px 4px' }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>Importa casi da CSV</h2>
        <IconButton iconProps={{ iconName: 'Cancel' }} ariaLabel="Chiudi" onClick={props.onDismiss} disabled={busy} />
      </div>
      <div style={{ padding: '0 24px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          Carica un file CSV con un caso per riga. Parti dal modello: contiene le intestazioni giuste e due righe di esempio da sostituire.
          Il file può essere salvato da Excel («CSV UTF-8» oppure «CSV con separatore: punto e virgola»).
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <DefaultButton iconProps={{ iconName: 'Download' }} text="Scarica il modello CSV" onClick={downloadTemplate} />
          <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" style={{ display: 'none' }} onChange={onFile} />
          <PrimaryButton iconProps={{ iconName: 'Upload' }} text={analysis ? 'Scegli un altro file' : 'Scegli il file CSV'} disabled={busy}
            onClick={function () { if (fileRef.current) { fileRef.current.click(); } }} />
          {fileName && <span className={styles.hint}>File: {fileName}</span>}
        </div>

        <details>
          <summary style={{ cursor: 'pointer' }}>Colonne del file ({IMPORT_COLUMNS.length})</summary>
          <table style={{ borderCollapse: 'collapse', fontSize: 13, marginTop: 8, width: '100%' }}>
            <tbody>
              {IMPORT_COLUMNS.map(function (c) {
                return (
                  <tr key={c.key} style={{ borderTop: '1px solid #e3e9ef' }}>
                    <td style={{ padding: '4px 8px', fontWeight: 600, whiteSpace: 'nowrap' }}>{c.header}{c.required ? ' *' : ''}</td>
                    <td style={{ padding: '4px 8px', color: '#5b6b7b' }}>{c.help}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className={styles.hint}>
            * indispensabili (almeno una delle due). Per lo stato «Completo» servono tutti i campi, esclusi Sales, citabilità e denominazione anonima: se ne manca qualcuno il caso viene importato come Bozza.
            L'ordine delle colonne non conta; le colonne sconosciute vengono ignorate.
          </div>
        </details>

        {error && <MessageBar messageBarType={MessageBarType.error} isMultiline={true} onDismiss={function () { setError(''); }}>{error}</MessageBar>}

        {analysis && analysis.fatal && <MessageBar messageBarType={MessageBarType.error} isMultiline={true}>{analysis.fatal}</MessageBar>}

        {analysis && !analysis.fatal && (
          <>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <span className={styles.badge + ' ' + styles.badgeDone}>{valid.length} {valid.length === 1 ? 'riga valida' : 'righe valide'}</span>
              {duplicates.length > 0 && <span className={styles.badge + ' ' + styles.badgeDraft}>{duplicates.length} {duplicates.length === 1 ? 'duplicato' : 'duplicati'}</span>}
              {failed.length > 0 && <span className={styles.badge} style={{ background: '#fde7e9', color: '#a4262c' }}>{failed.length} {failed.length === 1 ? 'riga con errori' : 'righe con errori'}</span>}
              {withWarnings.length > 0 && <span className={styles.hint}>{withWarnings.length} con avvisi</span>}
            </div>
            {analysis.ignoredColumns.length > 0 && (
              <MessageBar messageBarType={MessageBarType.info} isMultiline={true}>
                Colonne ignorate perché non fanno parte del modello: {analysis.ignoredColumns.join(', ')}.
              </MessageBar>
            )}
            {duplicates.length > 0 && (
              <Checkbox label={'Salta i duplicati (stesso cliente, progetto e anno già presenti): ' + duplicates.length + (duplicates.length === 1 ? ' riga' : ' righe')} checked={skipDuplicates}
                onChange={function (_, c) { setSkipDuplicates(!!c); }} />
            )}
            <div style={{ maxHeight: '34vh', overflow: 'auto', border: '1px solid #e3e9ef', borderRadius: 10 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f3f8fd', textAlign: 'left', position: 'sticky', top: 0 }}>
                    <th style={{ padding: '6px 8px' }}>Riga</th><th style={{ padding: '6px 8px' }}>Cliente</th><th style={{ padding: '6px 8px' }}>Progetto</th>
                    <th style={{ padding: '6px 8px' }}>Anno</th><th style={{ padding: '6px 8px' }}>Stato</th><th style={{ padding: '6px 8px' }}>Esito</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, PREVIEW_ROWS).map(function (r) {
                    const bad = r.errors.length > 0;
                    const skipped = !bad && r.duplicate && skipDuplicates;
                    return (
                      <tr key={r.line} style={{ borderTop: '1px solid #eef2f6', opacity: skipped ? 0.55 : 1 }}>
                        <td style={{ padding: '5px 8px' }}>{r.line}</td>
                        <td style={{ padding: '5px 8px' }}>{r.uc ? r.uc.cliente : r.raw[0]}</td>
                        <td style={{ padding: '5px 8px' }}>{r.uc ? r.uc.nomeProgetto : ''}</td>
                        <td style={{ padding: '5px 8px' }}>{r.uc ? r.uc.anno : ''}</td>
                        <td style={{ padding: '5px 8px' }}>{r.uc ? r.uc.stato : ''}</td>
                        <td style={{ padding: '5px 8px', color: bad ? '#a4262c' : r.warnings.length ? '#8a6100' : '#167a40' }}>
                          {bad ? r.errors.join(' ') : skipped ? 'Saltata (duplicato)' : r.warnings.length ? r.warnings.join(' ') : 'OK'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > PREVIEW_ROWS && <div className={styles.hint}>Anteprima delle prime {PREVIEW_ROWS} righe su {rows.length}: vengono importate tutte.</div>}
          </>
        )}

        {done && (
          <MessageBar messageBarType={MessageBarType.success} isMultiline={true}>
            Importazione completata: {done.imported} casi creati{done.failed ? ', ' + done.failed + ' rifiutati dal server' : ''}.
          </MessageBar>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <PrimaryButton
            iconProps={{ iconName: 'CloudUpload' }}
            text={busy ? 'Importazione in corso…' : 'Importa ' + toImport.length + (toImport.length === 1 ? ' caso' : ' casi')}
            disabled={busy || !analysis || !!analysis.fatal || toImport.length === 0 || !!done}
            onClick={runImport}
          />
          {busy && <Spinner size={SpinnerSize.small} />}
          {analysis && !analysis.fatal && (failed.length > 0 || (skipDuplicates && duplicates.length > 0)) && (
            <DefaultButton iconProps={{ iconName: 'Download' }} text="Scarica le righe scartate" onClick={downloadRejects} />
          )}
          <DefaultButton text={done ? 'Chiudi' : 'Annulla'} onClick={props.onDismiss} disabled={busy} />
        </div>
      </div>
    </Modal>
  );
};
