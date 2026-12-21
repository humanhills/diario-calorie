# Diario Calorie: progetto

Data: 21 dicembre 2026

## Perché

Serve un'app per il telefono, semplice e chiara, per sapere quante calorie si mangiano ogni giorno e confrontarle con il proprio fabbisogno: quanto mangiare per mantenere il peso e quanto per dimagrire. Nasce per uso personale, ma deve poterla usare chiunque: si condivide un link e ognuno la usa sul proprio telefono, con i propri dati.

## Obiettivi

- Calcolare il fabbisogno dai dati che la persona inserisce nell'app: calorie a riposo, calorie per mantenere il peso e calorie per dimagrire al ritmo scelto.
- Registrare in pochi tocchi quello che si mangia: si sceglie l'alimento, si scrivono i grammi e l'app calcola calorie, carboidrati, proteine e grassi.
- Mostrare il totale del giorno rispetto al proprio limite e i giorni passati.
- Avere già pronta una lista di alimenti comuni, a cui ognuno aggiunge i propri.
- Non dover copiare a mano i valori nutrizionali: se un alimento non è in lista, l'app li cerca su internet.
- Registrare i pasti anche a voce, per chi non ha tempo di scrivere.
- Assicurare ogni giorno una quantità utile di proteine, con un obiettivo dedicato.
- Proporre un piano settimanale di esempio, costruito sui cibi che piacciono alla persona, con le dosi che rispettano calorie e proteine. Nelle settimane successive, l'app propone variazioni che rispettano gli stessi limiti.

## Fuori dal progetto (per ora)

- Ricette composte (per esempio "la mia carbonara" come un unico alimento)
- Obiettivi per aumentare di peso
- Obiettivi in grammi per carboidrati e grassi: l'app li mostra, ma fissa un obiettivo solo per le proteine
- Intelligenza artificiale e server: voce e piano funzionano con regole dentro l'app (scelta dell'utente). Si potrà aggiungere più avanti
- Lista della spesa e ricette con procedimento
- Grafico del peso nel tempo
- Account, sincronizzazione tra più dispositivi, più profili sullo stesso telefono
- Lingue diverse dall'italiano

## Cosa non deve succedere

- Inserire un pasto non deve diventare una seccatura: se servono più di 3-4 tocchi per un alimento abituale, l'app ha fallito anche se funziona.
- L'app non deve mai proporre un obiettivo calorico pericolosamente basso, né un piano che lo superi.
- La voce non deve mai salvare qualcosa che la persona non ha visto: prima c'è sempre la conferma.
- I dati non devono mai uscire dal telefono senza che la persona lo decida (con il backup).
- I dati non devono andare persi senza preavviso.

## Vincoli

- Deve funzionare su iPhone e Android, senza passare dagli store e senza costi.
- Deve funzionare anche senza connessione, una volta aperta la prima volta.
- Deve poter essere condivisa con un semplice link.

## Modi di costruirla (approcci)

1. **Web app installabile (PWA) pubblicata su GitHub Pages.** Scelta. Si condivide con un link, si aggiunge alla schermata Home, funziona offline, è gratis. Svantaggio: i dati stanno nel browser del telefono, per questo c'è il backup.
2. **App nativa sugli store.** Scartata: costi (99 $ all'anno Apple, 25 $ Google), revisione di ogni versione e molto più lavoro per un'app semplice.
3. **Pagina pubblicata dentro Claude.** Scartata: non si installa bene sul telefono come un'app e non è comoda da far usare ad altri.

L'utente ha scelto l'approccio 1.

Per la voce e il piano settimanale l'utente ha scelto di **non usare l'intelligenza artificiale**: tutto funziona con regole dentro l'app, gratis e anche offline. L'alternativa scartata era usare Claude tramite un piccolo server: capirebbe qualsiasi frase e farebbe piani più vari, ma costa a ogni uso (a carico di chi pubblica l'app, anche per gli altri utenti), richiede internet e fa passare le frasi da un servizio esterno.

## Com'è fatta

### Primo avvio: "Il tuo profilo"

Campi richiesti:
- sesso (uomo / donna: la formula ha solo queste due varianti)
- età (da 18 a 100 anni: formula e deficit non sono pensati per i minorenni)
- altezza in cm (da 120 a 230)
- peso in kg, con un decimale (da 35 a 300)
- livello di attività, 5 livelli descritti a parole:
  1. Sedentario: lavoro seduto, niente sport (×1,2)
  2. Poco attivo: sport leggero 1-3 volte a settimana (×1,375)
  3. Moderatamente attivo: sport 3-5 volte a settimana (×1,55)
  4. Molto attivo: sport intenso 6-7 volte a settimana (×1,725)
  5. Estremamente attivo: lavoro fisico e allenamento quotidiano (×1,9)
- obiettivo: "Mantenere il peso" oppure "Perdere peso", con i kg da perdere e uno di questi due modi:
  - un ritmo: 0,25, 0,5 o 0,75 kg a settimana
  - una data entro cui arrivare

Dopo il salvataggio compare una schermata con i risultati (ricalcolata a ogni modifica del profilo):
- **Metabolismo a riposo**, con la formula Mifflin-St Jeor:
  - uomo: 10 × peso + 6,25 × altezza − 5 × età + 5
  - donna: 10 × peso + 6,25 × altezza − 5 × età − 161
- **Calorie per mantenere il peso** = metabolismo a riposo × fattore di attività
- **Calorie per dimagrire** = calorie per mantenere − deficit giornaliero
  - deficit giornaliero = kg a settimana × 7.700 ÷ 7 (0,25 kg ≈ 275 kcal, 0,5 kg ≈ 550 kcal, 0,75 kg ≈ 825 kcal)
  - con una data: kg a settimana = kg da perdere ÷ settimane rimanenti
- La data stimata in cui si raggiunge il peso obiettivo.
- Una frase in chiaro: è una stima e non sostituisce il parere di un medico o di un nutrizionista.

Le soglie di sicurezza (**mia scelta**):
- L'obiettivo giornaliero non scende mai sotto 1.200 kcal per le donne e 1.500 kcal per gli uomini. Se il ritmo o la data lo richiederebbero, l'app usa la soglia, lo spiega e mostra la nuova data stimata.
- Se il ritmo calcolato da una data supera 1 kg a settimana, l'app avvisa che è troppo veloce e propone una data più lontana.

Il calcolo vale anche per chi vuole solo mantenere: in quel caso l'obiettivo è uguale alle calorie per mantenere il peso.

**Obiettivo di proteine** (**mia scelta**): 1,5 g per ogni kg del peso obiettivo (del peso attuale per chi vuole mantenere), arrotondato al grammo. Per la persona dell'esempio, che punta a 78 kg, sono 117 g al giorno. Compare nella schermata dei risultati, nella schermata Oggi e nel piano.

### Schermata "Oggi" (la principale)

```
 ‹  Lunedì 21 dicembre  ›
 ┌──────────────────────────────┐
 │  1.420 / 1.900 kcal          │
 │  ███████████████░░░░░  480 rimaste │
 │  Carb 160 g · Prot 85 g · Grassi 45 g │
 └──────────────────────────────┘
 Colazione                 380 kcal
   Latte parz. scremato 200 g  92
   Fette biscottate 30 g       122
 Pranzo                    690 kcal
   Pasta di semola (cruda) 90 g 319
   ...
                      [ + ]
```

- Le frecce permettono di spostarsi tra i giorni e di aggiungere qualcosa a un giorno passato.
- Barra di avanzamento: diventa arancione oltre il 100% e mostra "X kcal in più".
- Gli alimenti sono divisi in Colazione, Pranzo, Cena e Spuntini (**mia scelta**). Il pasto viene scelto in automatico in base all'ora (prima delle 11 colazione, 11-15 pranzo, 15-18 spuntini, dopo le 18 cena) e si può cambiare.
- Toccando una voce la si modifica (grammi, pasto) o la si elimina.
- Le proteine si mostrano come "42 di 117 g"; carboidrati e grassi solo come totale.
- In basso a destra due pulsanti: il microfono ("Dimmi cosa hai mangiato") e il **+**.

### Aggiungere un alimento

1. Si tocca **+**.
2. Si apre la ricerca: in cima ci sono i preferiti e gli ultimi usati. Mentre si scrive, la lista si filtra senza tenere conto di accenti e maiuscole.
3. Si tocca un alimento e si scrivono i grammi (con la porzione tipica, se c'è, già proposta; per esempio 1 uovo = 60 g). I valori calcolati si vedono subito.
4. Si tocca **Aggiungi**.

**Ricerca su internet.** Se si è connessi, sotto "I tuoi alimenti" compare una seconda sezione, "Dal web", con i risultati di Open Food Facts: una banca dati libera e gratuita di prodotti confezionati, con molti prodotti italiani e i valori per 100 g presi dalle etichette. Toccando un risultato si inseriscono i grammi come per gli altri alimenti, e l'alimento viene salvato automaticamente tra "I miei alimenti", così la volta dopo si trova anche offline. Gli alimenti senza etichetta (pollo, mela, pasta sfusa…) li copre la lista già pronta. Se la ricerca online non risponde, l'app lo dice in una riga e continua a funzionare con la lista locale.

**Codice a barre** (**mia proposta**): un pulsante accanto alla ricerca apre la fotocamera, legge il codice a barre del prodotto e ne scarica i valori da Open Food Facts. Se il prodotto non è presente, propone l'inserimento manuale.

Inserimento manuale: per un cibo che non è in lista si scrivono nome, calorie ed eventualmente carboidrati, proteine e grassi della porzione mangiata. Una casella permette di salvarlo anche tra "I miei alimenti", in quel caso inserendo i valori per 100 g.


### Inserimento a voce

1. Si tocca il microfono: compare "Ti ascolto" con la trascrizione che si scrive mentre si parla e un esempio di frase ("80 grammi di pasta, due uova, una mela").
2. Si tocca **Fine** (o l'ascolto si chiude dopo qualche secondo di silenzio).
3. Compare **"Ho capito questo"**: l'elenco degli alimenti riconosciuti, ognuno con grammi e calorie, e il pasto. Ogni riga si può toccare per correggere grammi o alimento, o eliminare. Le parti non riconosciute sono mostrate a parte con il pulsante **Cerca**, che apre la ricerca (lista e web) già compilata.
4. **Aggiungi tutto** salva tutto in una volta.

Come l'app capisce la frase (regole, nessuna intelligenza artificiale):
- divide la frase in pezzi su "e", "poi", "più", virgole;
- riconosce il pasto da parole come "a colazione", "a pranzo", "a cena", "spuntino", "merenda"; altrimenti usa quello dell'ora;
- riconosce le quantità in cifre o in parole (uno… cento, mezzo, un etto = 100 g, mezzo chilo = 500 g) e le unità: grammi, etti, chili, millilitri e litri (contati come grammi), cucchiaio (10 g di olio, 15 g per il resto), cucchiaino (5 g), bicchiere (200 g), tazza (250 g), fetta, vasetto, pezzo e "uno/una/due" seguiti dall'alimento, usando la porzione tipica dell'alimento;
- se manca la quantità usa la porzione tipica e lo segnala ("porzione tipica");
- cerca l'alimento tra quelli della persona e della lista di base, ignorando accenti, maiuscole e la differenza tra singolare e plurale, e usando anche dei sinonimi salvati con ogni alimento (per esempio "insalata" → lattuga, "pasta al pomodoro" → pasta + passata di pomodoro).

Dove funziona il microfono: l'app usa il riconoscimento vocale del browser in italiano. Su Android (Chrome) funziona dentro l'app; su iPhone, nelle app aggiunte alla schermata Home, può non essere disponibile. In quel caso, o se il microfono non è autorizzato, l'app apre lo stesso passaggio con un campo di testo e suggerisce di usare il microfono della tastiera: il resto funziona allo stesso modo. Va detto nell'app che il riconoscimento vocale del browser può inviare l'audio al servizio di Google o di Apple.

### "I miei alimenti"

- Lista di tutti gli alimenti: quelli già pronti e quelli aggiunti dalla persona.
- Ogni alimento ha: nome, provenienza (lista pronta, web, aggiunto a mano), kcal, carboidrati, proteine e grassi per 100 g, porzione tipica facoltativa, stellina "preferito".
- Si possono aggiungere, modificare ed eliminare. Modificare un alimento non cambia i pasti già registrati: ogni pasto salva una copia dei valori del momento.
- Lista iniziale: circa 150 alimenti comuni italiani (cereali e pasta, pane e prodotti da forno, carne, pesce, uova, latte e latticini, legumi, verdura, frutta, frutta secca, condimenti, dolci e bevande comuni), con valori medi dalle tabelle nutrizionali italiane (CREA). Pasta, riso e legumi secchi sono indicati come "crudi", perché si pesano così. Una nota avvisa che i valori sono medi e che si possono correggere con l'etichetta del prodotto.

### "Piano": il piano settimanale

**Primo passo: "Cosa ti piace?"** Gli alimenti della lista sono divisi per gruppo (Colazione, Cereali e pane, Carne, Pesce, Uova e latticini, Legumi, Verdura, Frutta, Frutta secca e condimenti). Si toccano quelli che piacciono. Per poter creare il piano servono almeno: 3 fonti di proteine (carne, pesce, uova, latticini proteici o legumi), 2 fonti di carboidrati, 3 verdure e 2 frutti. Finché mancano, l'app dice quali. Poi **Crea il piano**.

**Come viene costruito** (regole, **mie scelte** sui numeri):
- 4 pasti con una quota delle calorie del giorno: colazione 20%, pranzo 35%, spuntino 10%, cena 35%.
- Ogni pasto segue uno schema:
  - colazione: un latticino o una bevanda, un carboidrato da colazione, un frutto;
  - pranzo: un carboidrato (pasta, riso, farro, pane…), una fonte di proteine, una verdura, olio;
  - spuntino: un frutto e uno yogurt o una frutta secca;
  - cena: una fonte di proteine, una verdura, un carboidrato (pane, patate…), olio.
- Per questo ogni alimento della lista ha un ruolo (carboidrato, proteine, verdura, frutta, latticino, condimento, frutta secca), una porzione minima e massima e un passo di arrotondamento (10 g per la pasta, un uovo intero, 5 g per l'olio…).
- Le dosi: verdura, frutta e olio partono da porzioni fisse (verdura 200 g, frutto 150 g, olio 10 g a pasto principale); carboidrato e fonte di proteine si calcolano per raggiungere insieme le calorie del pasto e la sua parte di proteine, poi si arrotondano restando nei limiti di porzione.
- Ogni giorno: calorie tra il 95% e il 100% dell'obiettivo, mai sopra; proteine almeno pari all'obiettivo. Se con i cibi scelti non è possibile, l'app lo dice e suggerisce quali cibi aggiungere.
- Varietà: la stessa fonte di proteine non compare a pranzo e a cena dello stesso giorno, né più di 2 volte nella settimana come piatto principale; se sono stati scelti, almeno 2 volte legumi e 2 volte pesce a settimana, come suggeriscono le linee guida italiane.

**La schermata del piano:** in alto la settimana (Lun… Dom) e, per il giorno scelto, le calorie e le proteine totali con il righello. Sotto, i 4 pasti con alimenti e grammi. Ogni pasto ha il pulsante **Mangiato**, che lo copia nel diario di quel giorno con un tocco. Toccando un alimento si può sostituire con un altro dello stesso ruolo tra quelli che piacciono: le dosi si ricalcolano.

**Dalla seconda settimana:** quando la settimana finisce (o con **Nuova settimana**), l'app propone le variazioni: circa un terzo dei piatti cambia con alimenti dello stesso ruolo usati meno la settimana prima, con le dosi ricalcolate. Ogni variazione si può accettare o scartare; **Altre proposte** ne genera di nuove. Calorie e proteine restano sempre nei limiti.

**Avvertenza** visibile nel piano: è un esempio costruito con regole generali e non sostituisce un nutrizionista, soprattutto per chi ha patologie, è in gravidanza o segue terapie.

### "Storico"

- Ultimi 30 giorni: data, totale kcal rispetto all'obiettivo, con un segno verde (entro il limite) o arancione (sopra il limite).
- In cima: la media delle calorie degli ultimi 7 giorni.
- Toccando un giorno si apre la sua schermata "Oggi".

### "Profilo"

- Modifica dei dati e dell'obiettivo, con il ricalcolo immediato. Pensato soprattutto per aggiornare il peso.
- Backup: "Scarica backup" salva un file con tutti i dati; "Ripristina backup" lo ricarica, chiedendo prima conferma perché sostituisce i dati attuali.
- Un promemoria ricorda di fare il backup se l'ultimo ha più di 30 giorni.
- "Cancella tutti i dati", con conferma.

### Navigazione

Barra in basso con 5 voci: Oggi · Piano · Alimenti · Storico · Profilo.

## Scelte tecniche

- HTML, CSS e JavaScript semplici, senza framework né passaggi di compilazione: è più facile da mantenere e da pubblicare su GitHub Pages.
- Manifest e service worker per l'installazione sulla schermata Home e per l'uso offline.
- Dati salvati nel browser del telefono (localStorage), chiedendo al browser di conservarli in modo persistente. Su iPhone, aggiungerla alla schermata Home protegge i dati dalla pulizia automatica di Safari; il primo avvio lo suggerisce con le istruzioni per iPhone e Android.
- Gli unici dati che escono dal telefono sono le parole cercate e i codici a barre inviati a Open Food Facts. Nessuna statistica di utilizzo.
- Lettura del codice a barre con una libreria JavaScript inclusa nell'app, perché Safari su iPhone non ha un lettore integrato.
- Pubblicazione su GitHub Pages da un repository GitHub dell'utente.
- Test automatici per i calcoli (fabbisogno, soglie, obiettivo di proteine, valori nutrizionali per grammi, totali del giorno), per la lettura delle frasi a voce (con un elenco di frasi di prova) e per il piano (ogni giorno rispetta calorie e proteine, regole di varietà).
- Aspetto: pulito, testi grandi e leggibili, pulsanti comodi da toccare con il pollice, tema chiaro e scuro secondo l'impostazione del telefono.

## Lasciato a chi costruisce

- Colori, icona e dettagli grafici, nel rispetto di quanto sopra.
- L'elenco preciso dei circa 150 alimenti, con porzioni tipiche, ruoli, limiti di porzione e sinonimi.
- Le frasi di prova per la voce, purché coprano i casi descritti sopra.
- Arrotondamenti: kcal intere, grammi di macronutrienti con un decimale nelle schede e interi nei totali.
- Nome dell'app: "Diario Calorie" (**mia scelta**, si può cambiare).
