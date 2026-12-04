# Novità

## 2.2.0 — 4 dicembre 2026
- **Tutti i campi obbligatori** per lo stato «Completo»: aggiunti fatturato, localizzazione, spesa, sintesi, vendor, tecnologie, servizi AD e KPI. Restano facoltativi il Sales di riferimento e il logo del cliente; la denominazione anonima, se vuota, viene generata. Le Bozze si possono salvare incomplete.
- La regola vale anche sul server e nell'importazione da CSV (una riga «Completo» incompleta entra come Bozza).
- I casi già salvati restano com'erano; per salvarli di nuovo come «Completo» vanno compilati tutti i campi.

## 2.1.0 — 27 novembre 2026
- **Importazione da CSV**: pulsante «Importa da CSV» con modello scaricabile, anteprima riga per riga (errori, avvisi, duplicati) e file delle righe scartate.
- Rimosso il campo **Soluzione implementata**: resta il solo campo «Soluzione». I dati già salvati non vanno persi (restano conservati e compaiono nell'Excel come colonna «storico» solo se presenti).

## 2.0.0 — 9 novembre 2026
- L'applicazione è ora solo **standalone** (server Linux): rimossa la versione SharePoint.
- **Versione visibile** nell'app (in basso) con data di build e le novità di ogni rilascio.
- **Aggiornamento semplice** sul server: `sudo ucm-update` (backup automatico e ritorno alla versione precedente se qualcosa non va).
- Gestione utenti dalla pagina web (solo amministratori).
- Nuovo campo facoltativo **Sales di riferimento**; **fatturato del cliente a scaglioni**.
- **Elaborazione dei testi con l'AI** a partire da appunti (facoltativa, richiede una chiave API sul server).
- Nuovo aspetto con i colori e il logo AD Consulting.

## 1.0.0 — ottobre 2026
- Archivio dei casi progettuali con ricerca, filtri e controllo dei duplicati.
- Scheda PDF A4 con anteprima, anonimizzazione dei clienti non citabili ed export Excel.
- Accesso con utente e password (ruoli lettura, editor, amministratore), controllo delle modifiche concorrenti.
