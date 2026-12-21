# Diario Calorie

Una web app per il telefono, semplice e in italiano, che:

- calcola il **fabbisogno** di ogni persona (metabolismo a riposo, calorie per mantenere il peso, calorie per dimagrire con un ritmo o entro una data) e l'**obiettivo di proteine** (1,5 g per kg del peso obiettivo);
- tiene il **diario del giorno**: si cerca un alimento, si scrivono i grammi e calorie, carboidrati, proteine e grassi si calcolano da soli;
- trova i prodotti confezionati **su internet** (Open Food Facts) e legge il **codice a barre** con la fotocamera;
- permette di dire **a voce** cosa si è mangiato ("a pranzo 80 grammi di pasta al pomodoro e una mela"), con una schermata di controllo prima di salvare;
- prepara un **piano settimanale** con i cibi che piacciono, con dosi che restano tra il 95% e il 100% delle calorie e raggiungono le proteine, e dalla seconda settimana propone delle variazioni;
- mostra lo **storico** degli ultimi 30 giorni.

Ognuno la usa sul proprio telefono: non ci sono account e non serve un server.

> I calcoli sono stime (formula Mifflin-St Jeor) e il piano è un esempio costruito con regole generali: non sostituiscono il parere di un medico o di un nutrizionista, soprattutto in caso di patologie, gravidanza o terapie.

## Installarla sul telefono

Aprite l'indirizzo dell'app nel browser, poi:

- **iPhone (Safari):** tasto Condividi → **Aggiungi alla schermata Home**. Su iPhone è importante: così Safari non cancella i dati dopo qualche settimana di non uso.
- **Android (Chrome):** menu ⋮ → **Installa app** (oppure "Aggiungi a schermata Home").

Dopo l'installazione l'app si apre come le altre e funziona anche senza connessione. Servono internet solo la ricerca dei prodotti sul web e il codice a barre.

## I dati e la privacy

- Tutti i dati (profilo, diario, alimenti, piano) restano **solo sul telefono**, nella memoria del browser.
- Escono dal telefono soltanto le **parole cercate** e i **codici a barre**, inviati a [Open Food Facts](https://it.openfoodfacts.org), una banca dati libera di prodotti alimentari.
- Il riconoscimento vocale usa quello del telefono: il browser può inviare l'audio a Google o ad Apple per trascriverlo. Se il microfono non è disponibile si può scrivere, o dettare con il microfono della tastiera.
- Nessuna statistica di utilizzo, nessuna pubblicità.
- Dal **Profilo** si scarica un **backup** (un file `.json`) e lo si può ripristinare, per esempio su un telefono nuovo. Conviene farlo ogni tanto: l'app lo ricorda dopo 30 giorni.

## Pubblicarla su GitHub Pages

L'app è fatta solo di file statici (HTML, CSS, JavaScript): non va compilata.

1. Mettete questi file in un repository GitHub pubblico.
2. Su GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. In **Settings → Environments → github-pages**, controllate che il ramo `main` possa pubblicare (oppure "No restriction").
4. A ogni modifica del ramo `main` il file `.github/workflows/pages.yml` pubblica l'app da solo. L'indirizzo è `https://<nome-utente>.github.io/<nome-repository>/`.

Quando pubblicate una nuova versione, cambiate il numero in `sw.js` (`const VERSION = 'dc-v1'` → `'dc-v2'`): così i telefoni scaricano i file nuovi alla prossima apertura.

## Per chi sviluppa

- Nessuna dipendenza da installare. Unica libreria inclusa: `vendor/zxing.min.js` ([@zxing/library](https://github.com/zxing-js/library) 0.21.3, licenza Apache 2.0) per leggere i codici a barre sui telefoni che non hanno un lettore integrato.
- Provarla in locale: `python3 -m http.server 8080` dalla cartella, poi http://localhost:8080.
- Test dei calcoli (Node 22): `npm test`.
- Prova completa nel browser (Playwright): `node tests/e2e/smoke.mjs`; salva le schermate in `design/screenshots/`.

Struttura:

```
index.html            la pagina
styles/app.css        aspetto (tema chiaro e scuro)
src/lib/              calcoli: fabbisogno, valori, ricerca, voce, piano, salvataggio
src/data/foods.js     lista di base (circa 180 alimenti, valori medi per 100 g)
src/ui/               le schermate
sw.js                 funzionamento offline
docs/superpowers/     progetto e piano di lavoro
design/               bozza grafica e schermate
```
