# KCounter

Una web app per il telefono, semplice e in italiano, che:

- calcola il **fabbisogno** di ogni persona (metabolismo a riposo, calorie per mantenere il peso, per dimagrire o per prendere peso con un ritmo o entro una data) e l'**obiettivo di proteine** (1,5 g per kg del peso obiettivo);
- tiene il **diario del giorno**: si cerca un alimento, si scrivono i grammi e calorie, carboidrati, proteine, grassi e **sale** si calcolano da soli. Ogni scheda mostra i valori per 100 g e per i grammi mangiati;
- mostra in alto un **indicatore delle calorie** e quattro **anelli** con i limiti del giorno: carboidrati, proteine, grassi e sale (massimo 5 g, il limite indicato dall'OMS);
- con il pulsante **Aggiungi** si sceglie come inserire il cibo: **a voce** ("a pranzo 80 grammi di pasta al pomodoro e una mela"), con il **codice a barre**, **cercando** il nome o **a mano**;
- trova i prodotti confezionati **su internet** (Open Food Facts);
- ha una lista di base di circa 200 alimenti, molti **vegetariani e vegani**, con filtri dedicati;
- prepara un **piano settimanale** con i cibi che piacciono, con dosi che restano tra il 95% e il 100% delle calorie, raggiungono le proteine e rispettano i limiti. Per ogni pasto ci sono due pulsanti: **"L'ho mangiato"** lo copia nel diario e **"Varianti"** propone 3 alternative che tengono la giornata nel fabbisogno;
- nella sezione **Progressi** del profilo tiene il **peso** con il grafico e le **foto** con la data;
- nella sezione **Salute** tiene la **pressione** (massima, minima, battiti, con data e ora) e le **analisi**: si fotografano i fogli, l'app ne legge il testo, si controlla, si aggiunge la data e si salva. Le analisi si possono poi cercare per parola (per esempio "colesterolo");
- mostra lo **storico** degli ultimi 30 giorni.

Ognuno la usa sul proprio telefono: non ci sono account e non serve un server.

> I calcoli sono stime (formula Mifflin-St Jeor) e il piano è un esempio costruito con regole generali. Le indicazioni sulla pressione sono generali. Niente di tutto questo sostituisce il parere di un medico o di un nutrizionista, soprattutto in caso di patologie, gravidanza o terapie.

## Installarla sul telefono

Aprite l'indirizzo dell'app nel browser, poi:

- **iPhone (Safari):** tasto Condividi → **Aggiungi alla schermata Home**. Su iPhone è importante: così Safari non cancella i dati dopo qualche settimana di non uso.
- **Android (Chrome):** menu ⋮ → **Installa app** (oppure "Aggiungi a schermata Home").

Dopo l'installazione l'app si apre come le altre e funziona anche senza connessione. Internet serve solo per la ricerca dei prodotti sul web, per il codice a barre e, **la prima volta** che si leggono delle analisi, per scaricare il programma che legge il testo (circa 6 MB, poi resta sul telefono).

Chi usava la versione precedente ("Diario Calorie") trova tutti i suoi dati: l'aggiornamento arriva da solo alla prossima apertura.

## I dati e la privacy

- Tutti i dati (profilo, diario, alimenti, piano, peso, pressione, analisi e foto) restano **solo sul telefono**, nella memoria del browser.
- Le **foto** delle analisi e del corpo e il **testo delle analisi** non escono mai dal telefono: il testo viene letto sul telefono stesso, senza inviarlo a nessun servizio.
- Escono dal telefono soltanto le **parole cercate** e i **codici a barre**, inviati a [Open Food Facts](https://it.openfoodfacts.org), una banca dati libera di prodotti alimentari.
- Il riconoscimento vocale usa quello del telefono: il browser può inviare l'audio a Google o ad Apple per trascriverlo. Se il microfono non è disponibile si può scrivere, o dettare con il microfono della tastiera.
- Nessuna statistica di utilizzo, nessuna pubblicità.
- Dal **Profilo** si scarica un **backup** (un file `.json`) che comprende tutto, foto incluse: prima di scaricarlo l'app dice quanto pesa. Si ripristina dal Profilo o, su un telefono nuovo, dalla prima schermata ("Ripristina un backup"). Vanno bene anche i backup della versione precedente. Conviene farlo ogni tanto: l'app lo ricorda dopo 30 giorni. Il file contiene dati sulla salute: conservatelo in un posto sicuro.

## Pubblicarla su GitHub Pages

L'app è fatta solo di file statici (HTML, CSS, JavaScript): non va compilata.

1. Mettete questi file in un repository GitHub pubblico.
2. Su GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. In **Settings → Environments → github-pages**, controllate che il ramo `main` possa pubblicare (oppure "No restriction").
4. A ogni modifica del ramo `main` il file `.github/workflows/pages.yml` pubblica l'app da solo. L'indirizzo è `https://<nome-utente>.github.io/<nome-repository>/`.

Quando pubblicate una nuova versione, cambiate il numero in `sw.js` (per esempio `const VERSION = 'dc-v2'` → `'dc-v3'`): così i telefoni scaricano i file nuovi alla prossima apertura.

## Per chi sviluppa

- Nessuna dipendenza da installare. Librerie incluse, entrambe con licenza Apache 2.0:
  - `vendor/zxing.min.js` ([@zxing/library](https://github.com/zxing-js/library) 0.21.3) per leggere i codici a barre sui telefoni che non hanno un lettore integrato;
  - `vendor/tesseract/` ([Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 con i dati per l'italiano) per leggere il testo delle analisi. Si scarica solo quando serve.
- Provarla in locale: `python3 -m http.server 8080` dalla cartella, poi http://localhost:8080.
- Test dei calcoli (Node 22): `npm test`.
- Prove complete nel browser (Playwright): `node tests/e2e/smoke.mjs` (salva le schermate in `design/screenshots/`), `node tests/e2e/components.mjs` e `node tests/e2e/ocr.mjs`.

Struttura:

```
index.html            la pagina
styles/app.css        aspetto
src/lib/              calcoli: fabbisogno, valori, ricerca, voce, piano, pressione, foto, lettura del testo, salvataggio
src/data/foods.js     lista di base (circa 200 alimenti, valori medi per 100 g)
src/ui/               le schermate
sw.js                 funzionamento offline
vendor/               librerie incluse
docs/superpowers/     progetto e piano di lavoro
design/               bozza grafica e schermate
```
