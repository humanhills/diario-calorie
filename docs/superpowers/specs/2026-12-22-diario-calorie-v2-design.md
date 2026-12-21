# Diario Calorie, versione 2: progetto

Data: 22 dicembre 2026. Parte dall'app già pubblicata (progetto del 21 dicembre, `2026-12-21-diario-calorie-design.md`), che resta valido per tutto ciò che qui non cambia.

## Perché

La persona ha provato l'app sul telefono e la trova buona. Ora vuole che diventi uno strumento per seguire la propria salute nel tempo, non solo le calorie: pressione, analisi del sangue, peso e foto dei progressi, tutto con la data, per poterli rivedere e mostrare al medico. Vuole anche capire a colpo d'occhio se sta esagerando con carboidrati, grassi o sale, e inserire i cibi più in fretta. Lo stile deve diventare chiaro e "fresco", sul modello della reference Dribbble "Greens Co" (app di frutta e verdura): bianco, verde, card morbide, icone al posto delle foto.

## Obiettivi

1. **Salute**, una nuova sezione del menu:
   - **Pressione:** misure con massima, minima, battiti (facoltativi), data e ora; andamento nel tempo.
   - **Analisi:** si fotografano i fogli (anche più pagine), l'app ne legge il testo sul telefono, la persona lo controlla e lo salva con la data. Le analisi restano consultabili e si possono cercare.
2. **Sale:** l'app conta il sale del giorno (limite 5 g) partendo dagli alimenti inseriti.
3. **Quattro valori con limite:** carboidrati, proteine, grassi e sale hanno sempre un riferimento e sono mostrati come anelli (grafici a torta stilizzati) animati.
4. **Nuovo stile chiaro**, ispirato alla reference, senza immagini: solo icone.
5. **Animazioni** fluide tra le schede e al tocco.
6. **Pulsante "Aggiungi"** ben visibile in alto. Al tocco fa scegliere, con grandi icone e testo, tra Voce, Codice a barre, Cerca e A mano. Si vedono sempre i valori per 100 g e quelli per i grammi mangiati.
7. **Più alimenti vegetariani e vegani** (tempeh, seitan, soia e altri).
8. **Piano settimanale:** accanto a ogni pasto, un pulsante per segnarlo come mangiato e uno per vedere 3-4 varianti che rispettano il fabbisogno del giorno.
9. **Progressi nel Profilo:** peso con data e grafico, foto con data.
10. **Primo avvio più chiaro, con l'obiettivo principale:** perdere peso, mantenerlo o prendere peso, ognuno con i suoi valori.
11. **Nuova icona dell'app:** l'uovo della reference della persona, nei colori dell'app.
12. **Anello delle calorie al centro di Oggi**, più evidente, con un'animazione d'ingresso in sequenza.

## Fuori dal progetto (per ora)

- Riconoscere i singoli valori delle analisi (glicemia, colesterolo…) con grafici e intervalli di riferimento: l'app salva il testo, non lo interpreta.
- Promemoria e notifiche (per esempio "misura la pressione").
- Confronto affiancato tra due foto dei progressi.
- Intelligenza artificiale e server: restano esclusi, come nella versione 1. La lettura delle analisi avviene sul telefono.
- Tema scuro: viene tolto.
- Ricomposizione corporea (perdere grasso e prendere muscolo insieme): l'obiettivo è uno solo per volta.

## Cosa non deve succedere

- Una foto di analisi o del corpo non deve mai lasciare il telefono, se non nel backup che la persona scarica.
- Il testo letto da una foto non deve essere salvato senza che la persona l'abbia visto e potuto correggere.
- La pressione non deve sembrare una diagnosi: ogni etichetta è accompagnata dall'invito a parlarne con il medico.
- Un anello non deve far sembrare "sbagliato" raggiungere le proteine: per le proteine il riferimento è un obiettivo da raggiungere, per gli altri tre è un tetto.
- Le animazioni non devono rallentare l'inserimento: nessuna dura più di 0,4 s prima che si possa toccare di nuovo, e con "Riduci movimento" attivo sul telefono spariscono.
- Inserire un cibo abituale non deve richiedere più tocchi di prima: la scelta del metodo aggiunge un tocco, che si recupera perché il pulsante è sempre in vista.
- I dati della versione 1 già sul telefono non devono andare persi.

## Vincoli

- Resta tutto come nella versione 1: web app (PWA) su GitHub Pages, HTML/CSS/JS senza build, dati solo sul telefono, funziona offline, in italiano.
- Le foto vanno in IndexedDB (localStorage non basta); il resto dei dati resta nella chiave attuale, con migrazione automatica.
- La lettura del testo dalle foto usa Tesseract.js con la lingua italiana, copiato dentro il progetto (non da un CDN). Si scarica solo al primo uso (circa 5-8 MB), poi funziona anche offline.

## Approcci considerati

**Lettura delle analisi:**
1. *Sul telefono con Tesseract.js (scelto).* Nessun server, niente esce dal telefono, coerente con la scelta "senza AI" della versione 1. Limite: con foto storte o poco luminose il testo ha errori, per questo c'è sempre la schermata di controllo.
2. *Con un servizio di intelligenza artificiale.* Lettura molto migliore e valori già strutturati, ma richiede una chiave a pagamento e manda dati sanitari fuori dal telefono. Escluso.
3. *Solo foto senza testo.* Semplice, ma non si può cercare. Non soddisfa "digitalizzarli a livello testuale".

**Posizione del pulsante Aggiungi:**
1. *Grande pulsante verde in alto nella schermata Oggi più pulsante rotondo al centro del menu, come il carrello della reference (scelto).* Sempre in vista, da ogni scheda.
2. *Solo pulsante in alto.* Non raggiungibile dalle altre schede.
3. *Le quattro scelte sempre aperte in Oggi.* Occupa troppo spazio sopra i pasti.

## Il progetto

### Menu e navigazione

Menu in basso, verde come nella reference, con incavo al centro: **Oggi · Piano · (+) · Alimenti · Salute**. Il (+) è un cerchio verde con bordo bianco che sporge dal menu e apre la scelta del metodo.

- **Profilo** si apre dall'icona persona in alto a destra in Oggi.
- **Storico** si apre dall'icona calendario in alto in Oggi.
- Gli indirizzi attuali (`#/oggi`, `#/piano`, `#/alimenti`, `#/storico`, `#/profilo`) restano validi. Si aggiungono `#/salute`, `#/salute/analisi` e `#/profilo/progressi`.

### Stile

- **Sfondo** grigio chiarissimo `#F2F4F3`; card bianche, angoli 20 px, ombra appena percettibile.
- **Colori:**
  - verde principale `#2E9E4F`, verde scuro `#1E7A3A` per testi su chiaro, verde tenue `#E7F5EC` per i fondi;
  - accento arancio `#F28C28`, solo per badge e "da guardare", come il pallino arancio della reference;
  - rosso `#E5484D` per eliminare e per i limiti superati;
  - testo `#17201A`, testo secondario `#69736C`, linee `#E8ECEA`.
- **Anelli dei valori**, con colori presi dalla frutta: carboidrati giallo banana `#F2B01E`, proteine verde `#2E9E4F`, grassi viola uva `#8B5CD6`, sale azzurro `#2F9BD6`. Quando un limite è superato, l'anello diventa rosso.
- **Pasti con icona e colore:** colazione (sole, giallo), pranzo (piatto, verde), spuntini (mela, arancio), cena (luna, viola).
- **Carattere:** Plus Jakarta Sans (400-800), copiato nel progetto. Titoli in grassetto pieno; il banner "Aggiungi" in maiuscolo e grassetto come "TODAY'S ORGANIC PICKS".
- **Elementi presi dalla reference:**
  - tessere delle categorie con icona sopra il testo, quella scelta piena di verde;
  - pulsanti `+` / `−` quadrati verdi;
  - titoli di sezione in verde su fondo verde (come "My Cart");
  - card informative verdi;
  - pulsanti principali verdi a tutta larghezza, angoli 14 px;
  - pulsanti di modifica con bordo verde e icona matita.
- **Icone** a contorno, spessore 1,8, mai immagini. Ogni gruppo di alimenti ha la sua icona in un quadratino colorato.
- **Tema scuro tolto:** `color-scheme: light`, colore della barra del telefono verde.

### Animazioni

- **Cambio scheda:** il contenuto scivola di 16 px e appare in 220 ms (`cubic-bezier(.2,.8,.2,1)`), verso destra o sinistra secondo la posizione della scheda. L'icona attiva ottiene una pillola chiara che si allarga.
- **Pannelli dal basso:** salgono con un leggero rimbalzo (320 ms, `cubic-bezier(.34,1.4,.64,1)`); lo sfondo scurisce in dissolvenza.
- **Pulsanti, tessere e righe:** al tocco si rimpiccioliscono al 96% e tornano indietro.
- **Anelli:** si riempiono da zero all'apertura, con 80 ms di ritardo l'uno dall'altro, e i numeri contano fino al valore. Quando aggiungi un cibo, si aggiornano con lo stesso movimento.
- **Dopo "Aggiungi":** un segno di spunta che si disegna e il messaggio in basso che sale.
- **Liste:** al primo ingresso le righe compaiono una dopo l'altra (30 ms tra una e l'altra, al massimo 10 righe).
- **Riduci movimento** (`prefers-reduced-motion`): restano solo le dissolvenze brevi.

### Icona dell'app

- Forma ripresa dall'immagine data dalla persona: un uovo visto dall'alto.
  - albume beige chiaro `#FFF6E4` dalla forma irregolare;
  - anello verde `#2E9E4F` aperto in alto a sinistra, con estremità arrotondate;
  - tuorlo arancio `#F28C28` con una lieve ombra più scura `#E27512` in basso a destra.
- Fondo bianco (proposta A, consigliata). La proposta B, con fondo verde, è nel mockup: vale quella che la persona sceglie.
- File: `icons/icon.svg`, PNG 192 e 512 (anche "maskable", con l'uovo dentro la zona sicura) e `apple-touch-icon.png` 180, rigenerati dall'SVG.

### Primo avvio e obiettivo

Due passi, con una barra di avanzamento ("1 di 2"), poi la schermata dei risultati.

1. **"Parliamo di te":**
   - sesso con due tessere (Uomo, Donna);
   - età, altezza e peso affiancati, con l'unità dentro il campo;
   - livello di attività come elenco con la spiegazione sotto ogni livello;
   - "Avanti".
2. **"Qual è il tuo obiettivo?":** tre tessere grandi con icona: **Perdere peso**, **Mantenere il peso**, **Prendere peso**.
   - **Perdere peso:** quanti kg (il peso obiettivo si calcola e si vede accanto). Poi il ritmo, 0,25, 0,5 o 0,75 kg a settimana, oppure una data. Valgono le regole della versione 1: soglia minima di calorie, avviso se troppo veloce, data passata.
   - **Prendere peso:** quanti kg, con il peso obiettivo accanto. Poi il ritmo, 0,25 o 0,5 kg a settimana, oppure una data.
     - Calorie in più al giorno = ritmo × 7.700 ÷ 7 (275 o 550 kcal);
     - con una data che richiede più di 0,5 kg a settimana compare l'avviso "troppo veloce" e si usa 0,5;
     - nessun tetto massimo alle calorie oltre a questo.
   - **Mantenere:** nessun altro campo.
   - **Riquadro verde di anteprima,** aggiornato mentre si scrive: calorie al giorno e data in cui si arriva al peso obiettivo.
   - "Calcola il mio fabbisogno".
3. **"Il tuo fabbisogno":**
   - a riposo, per mantenere e il limite per l'obiettivo (evidenziato);
   - i quattro valori del giorno: proteine (obiettivo), carboidrati, grassi e sale (tetti);
   - la data d'arrivo e la nota sulle stime;
   - "Inizia il diario".

**Regole comuni a tutti gli obiettivi:**
- Le proteine sono sempre 1,5 g × peso obiettivo. Per "mantenere", il peso obiettivo è il peso attuale.
- Il Profilo usa gli stessi campi e la stessa scelta a tessere.
- I profili della versione 1 ("lose" e "maintain") restano validi così come sono.

### Oggi

- **Intestazione verde con angoli bassi arrotondati** (come "My Cart"), alta come nel mockup. Contiene:
  - icona calendario (Storico) e icona persona (Profilo), con il giorno e le frecce in mezzo;
  - **al centro, l'anello delle calorie** (124 px), con:
    - 48 tacche tutt'intorno;
    - arco bianco spesso con un pallino arancio sulla punta;
    - dentro, il numero delle kcal rimaste (o "in più") e la scritta "kcal rimaste" su due righe;
  - **ai lati due riquadri chiari:** a sinistra "mangiate" (icona posate), a destra "il tuo limite" (icona bersaglio);
  - sotto, il pulsante bianco a tutta larghezza **"+ AGGIUNGI CIBO"** con testo verde in grassetto.
- **Animazione d'ingresso in sequenza** (circa 1,6 s, solo alla prima apertura del giorno o dell'app):
  1. le tacche compaiono una dopo l'altra in senso orario;
  2. l'arco si disegna con il pallino arancio che lo guida, e le tacche sotto l'arco si accendono al suo passaggio;
  3. il numero centrale entra da sfocato a nitido e conta fino al valore;
  4. i riquadri laterali entrano dai lati;
  5. salgono il pulsante "Aggiungi cibo" e la card dei quattro anelli, che si riempiono uno dopo l'altro.
- **Tornando sulla scheda Oggi,** la sequenza dura al massimo 0,6 s (arco e numeri). Il resto dello schermo si può toccare subito.
- **Oltre il limite:** l'arco è pieno, il pallino è rosso, al centro c'è "+120" e la scritta "kcal in più".
- **Card bianca sovrapposta all'intestazione** con i **4 anelli** in fila: Carboidrati, Proteine, Grassi, Sale. Ogni anello mostra il valore al centro e sotto "di 230 g" o "max 5 g".
- **I limiti:**
  - carboidrati: massimo il 55% delle calorie obiettivo ÷ 4 (con 1.850 kcal fanno 254 g);
  - grassi: massimo il 35% ÷ 9 (72 g);
  - sale: massimo 5 g;
  - proteine: obiettivo 1,5 g × peso obiettivo, come oggi.
- **Colori degli anelli:**
  - dal 90% al 100% del tetto compare un pallino arancio;
  - oltre il 100% l'anello diventa rosso e dice "+12 g";
  - le proteine, raggiunte, mostrano una spunta verde.
- **Pasti:** card bianche con icona e colore del pasto, totale kcal e righe dei cibi. Ogni card ha un `+` verde quadrato per aggiungere a quel pasto (apre la scelta del metodo con il pasto già scelto).
- **Promemoria backup e voce:** restano come oggi.

### Aggiungi: scelta del metodo

Pannello dal basso "Aggiungi a **Pranzo**". In alto la scelta del pasto (4 pillole, preselezionato in base all'ora). Sotto, 4 grandi tessere in griglia 2×2, ognuna con icona grande in un quadrato verde tenue, nome in grassetto e una riga di spiegazione:

- **Voce** ("Dimmi cosa hai mangiato")
- **Codice a barre** ("Inquadra la confezione")
- **Cerca** ("Nei tuoi alimenti e sul web")
- **A mano** ("Scrivi nome e valori")

Ogni tessera porta al flusso già esistente (voce, scansione, ricerca, inserimento a mano). Se la ricerca non trova nulla, compare "Non lo trovi? Inseriscilo a mano".

### Grammi (schermata dell'alimento)

- In alto: nome, provenienza e icona del gruppo.
- Grammi con i pulsanti `−` / `+` quadrati verdi, il numero grande al centro e le porzioni rapide.
- Tabella a due colonne, **"per 100 g"** e **"per 150 g"** (i grammi scelti, aggiornati in tempo reale), con kcal, carboidrati, proteine, grassi e sale.
- Pulsante verde "Aggiungi · 210 kcal".
- Se il sale dell'alimento non è noto si legge "non indicato" e conta 0.

### Sale

- Ogni alimento ha un nuovo valore, **sale per 100 g**.
- **Alimenti di base:** valori medi inseriti per tutti, ricavati dal sodio delle tabelle CREA (sale = sodio × 2,5), arrotondati a 0,01 g.
- **Open Food Facts:** si usa `salt_100g`, oppure `sodium_100g × 2,5`.
- **Inserimento a mano e modifica:** c'è il campo "Sale (g)", facoltativo.
- **Alimenti già salvati dall'utente senza sale:** contano 0 e nella schermata dell'alimento mostrano "non indicato".

### Alimenti vegetariani e vegani

- **Nuovi alimenti** (circa 20): tempeh, seitan, tofu affumicato, soia gialla secca, granulare di soia, lupini, yogurt di soia, burger vegetale, polpette vegetali, mopur, lievito alimentare in scaglie, falafel, tahina, semi di chia, semi di lino, semi di zucca, bevanda di riso, bevanda di mandorla, panna di soia, formaggio vegetale.
- **Ruolo nel piano:** le fonti proteiche (tempeh, seitan, tofu, soia, mopur, burger) hanno il ruolo "proteine".
- **Nuovo dato per ogni alimento**, `diet`: `vegano`, `vegetariano` oppure nessuno.
- **Filtri:** in Alimenti e nella scelta dei cibi del piano compaiono i filtri "Vegetariani" e "Vegani".

### Piano

- Ogni card pasto della giornata ha due pulsanti:
  - **"L'ho mangiato"** (verde pieno, icona spunta): aggiunge al diario i cibi del pasto con i grammi del piano. Per oggi e i giorni passati li aggiunge a quel giorno. Per i giorni futuri il pulsante dice "Aggiungi a oggi" e li aggiunge a oggi. Poi diventa "Nel diario" con la spunta.
  - **"Varianti"** (bordo verde, icona rimescola): apre un pannello con **3-4 versioni alternative di quel pasto**, costruite con i cibi che piacciono. Ognuna mostra i cibi con i grammi, le kcal e le proteine. Le varianti sono scelte in modo che, al posto del pasto attuale, la giornata resti tra il 95 e il 100% delle calorie, con le proteine raggiunte e gli altri limiti rispettati. Toccando "Usa questa" il pasto viene sostituito. "Altre varianti" ne propone di nuove.
- **Il piano rispetta tutti e quattro i valori:** calorie dal 95 al 100%, proteine almeno all'obiettivo, carboidrati e grassi sotto i tetti, sale sotto 5 g. Se un giorno sfora, il pianificatore sostituisce l'alimento più salato o più grasso con uno simile tra quelli che piacciono.

### Salute

Scheda con titolo verde e una scelta in alto: **Pressione | Analisi**.

**Pressione**
- **Card in evidenza** con l'ultima misura: "128/82" grande, i battiti, data e ora, e l'etichetta colorata della categoria.
- **Media degli ultimi 7 giorni.**
- **Grafico** delle ultime 30 misure, con due linee (massima e minima) e una linea tratteggiata a 140/90.
- **Elenco delle misure** raggruppate per giorno; toccando si modifica o si elimina.
- **Pulsante verde "Nuova misura"**, che apre un pannello con:
  - massima, minima e battiti (facoltativi);
  - data e ora, già compilate con l'adesso;
  - una nota facoltativa (es. "dopo caffè").
- **Controlli:**
  - massima tra 70 e 250, minima tra 40 e 150, massima maggiore della minima, battiti tra 30 e 220;
  - non si può inserire una data futura.
- **Categorie** (linee guida europee ESC/ESH; vale la più alta tra massima e minima):

| Categoria | Massima | Minima | Colore |
|---|---|---|---|
| Ottimale | < 120 | < 80 | verde |
| Normale | 120–129 | 80–84 | verde |
| Normale-alta | 130–139 | 85–89 | arancio |
| Alta (grado 1) | 140–159 | 90–99 | rosso |
| Alta (grado 2) | 160–179 | 100–109 | rosso |
| Molto alta (grado 3) | ≥ 180 | ≥ 110 | rosso |

- **Note sotto le misure:**
  - sempre: "Indicazioni generali: parlane con il tuo medico";
  - per il grado 3, in più: "Se hai sintomi come dolore al petto o mal di testa forte, chiama il 112."

**Analisi**
- **Elenco** con data e titolo (es. "Esami del sangue"), con un campo di ricerca che cerca nel testo.
- **Pulsante verde "Nuove analisi".** Il flusso:
  1. "Fotografa i fogli" (fotocamera) oppure "Scegli dalle foto", anche più pagine;
  2. lettura con barra di avanzamento "Sto leggendo la pagina 1 di 2…" (il primo uso scarica la lingua italiana, con avviso);
  3. schermata di controllo: le miniature delle pagine sopra, il testo modificabile sotto, il titolo (precompilato "Esami del sangue"), la data delle analisi (obbligatoria, non futura) e una nota;
  4. "Salva".
- **Se la lettura fallisce o non è disponibile**, si salvano lo stesso le foto e si può scrivere il testo a mano.
- **Dettaglio:** testo, pagine (toccando si ingrandiscono), Modifica ed Elimina (con conferma).
- **Le foto** sono ridotte a un massimo di 2000 px sul lato lungo, in JPEG.

### Profilo → Progressi

Nel Profilo, sotto il fabbisogno, una card "Progressi" apre `#/profilo/progressi`, con una scelta in alto: **Peso | Foto**.

**Peso**
- Ultimo peso grande e variazione dall'inizio ("−2,4 kg dal 21 dic").
- Grafico con linea del peso obiettivo.
- Elenco con data.
- "Nuovo peso": peso e data (oggi, modificabile, non futura).
- Se la data è la più recente, il peso aggiorna anche il profilo: il fabbisogno viene ricalcolato, compare il messaggio "Fabbisogno aggiornato: 1.820 kcal" e il piano si riadatta, come già succede quando si cambia il profilo.

**Foto**
- Griglia di foto con la data sotto, dalla più recente.
- "Aggiungi foto": fotocamera o galleria, data (oggi, modificabile) e nota facoltativa.
- Toccando una foto si apre a tutto schermo, con data, scorrimento tra le foto ed Elimina.
- Le foto sono ridotte a 1280 px.

### Dati e backup

- **Dati strutturati** (nella chiave attuale, con versione dei dati 2):
  - `pressure[]` (id, `at` ISO data+ora, sys, dia, pulse?, note?);
  - `labs[]` (id, date, title, text, note?, photoIds[]);
  - `weights[]` (id, date, kg);
  - `progressPhotos[]` (id, date, note?, photoId).
- **Migrazione:** i dati della versione 1 diventano versione 2 senza perdite; il peso del profilo diventa il primo punto dei progressi, con la data del primo uso.
- **Foto in IndexedDB** (`diario-calorie`, archivio `photos`: id, blob, tipo).
- **Il backup** comprende tutto, foto incluse (codificate nel file). Il file può diventare grande e l'app lo dice prima di scaricarlo. Il ripristino accetta sia i backup della versione 1 sia quelli nuovi.
- **"Cancella tutti i dati"** svuota anche le foto.
- **Service worker:** passa a una nuova versione. Tesseract e la lingua italiana non sono precaricati: vanno in una cache a parte al primo uso.

## Scelte lasciate a chi costruisce

- Le icone esatte (purché a contorno, coerenti, una per ogni gruppo di alimenti e una per ogni pasto).
- Come disegnare i grafici della pressione e del peso (SVG fatto a mano, nessuna libreria).
- Le varianti dei pasti: come generarle, purché rispettino le regole del piano e non ripetano il pasto attuale.
- I valori esatti di sale degli alimenti di base, entro le medie note.
