# Adriatic Trade — izvor porudžbine i Meta Pixel

## Aktivna reklama ostaje netaknuta

Ovo izdanje ne menja Meta kampanju, budžet, URL oglasa, proizvode, prodajne kvote, dostavu, Minimax, fiskalizaciju, niti postojeće porudžbine. Pixel je **isključen** dok vlasnik ne dostavi provereni Pixel/Dataset ID. CAPI nije deo ovog izdanja.

## Kako čitati administraciju

- Izvor je poslednji prepoznati dolazak u istoj kartici (važi 30 min od dolaska), i samo ako je posetilac prihvatio opcioni marketing.
- `Instagram reklama` zahteva eksplicitni UTM izvor Instagram i plaćeni medij (npr. paid_social). `Instagram (neoznačeno)` označava prepoznat Instagram, bez dokaza da je poseta reklamna. `Meta (neoznačeno)` je samo indikator fbclid bez platforme, ne dokaz plaćene reklame. Ne čuva se sam fbclid.
- `Direktno / bez oznake` znači da nema informacije o refereru; nije dokaz da je kupac ručno upisao adresu. `Nepoznat izvor` uključuje stare porudžbine, odbijenu saglasnost, istek ili izostanak podataka.
- Oznaka nije dokaz uzročne veze između reklame i kupovine, niti se može retroaktivno rekonstruisati. Ne postoji garancija da će Meta i panel brojati isto. Kod Meta algoritamske atribucije može biti drugačiji vremenski prozor i view-through atribucija.
- Filter izvora se primenjuje na serveru pre limita, uz postojeće filtere. Sažetak i opšti CSV obuhvataju prikazane porudžbine (maks. 100); kurirski CSV je nepromenjen. Naplaćene su one sa statusom naplate „Plaćeno“; prikaz je vrednost robe bez dostave, ne dobit.
- Kod sledećeg oglasa koristiti npr. https://adriatictrade.rs/proizvodi.html?utm_source=instagram&utm_medium=paid_social&utm_campaign=cvet_soli_decembar_2026
- Evidencija se dodaje kao opcioni događaj nakon prijema. Neuspeh evidencije ne sprečava prijem porudžbine. Ponovljena dostava istog submission_id ne menja izvor. Nema migracije D1.

## Aktiviranje Pixela — poseban odobreni korak

1. Meta Events Manager > Connect data > Web: kreirati Dataset/Pixel u odgovarajućem poslovnom nalogu Adriatic Trade.
2. Dostaviti isključivo javni numerički ID (ne pristupni token ili lozinku). U `assets/js/analytics-config.js` postaviti `metaPixelId` i `metaEnabled: true` u zasebnom PR-u. Uvećati verziju URL-a config skripte na svim stranicama.
3. U Events Manager-u isključiti automatsko napredno podudaranje i automatsko praćenje bez koda; potvrditi vlasništvo nad domenom i nalogom. Nema slanja podataka iz polja formi.
4. Nova saglasnost za marketing s aktivnim Pixelom traži se od posetioca čak i ako je ranije prihvatio samo merenje izvora. Analytics i marketing su nezavisni.
5. U Test Events proveriti PageView, ViewContent, AddToCart, InitiateCheckout i Purchase (RSD, vrednost robe iz serverskog odgovora, eventID = ID porudžbine). Proveriti da odbijanje i povlačenje zaustavljaju događaje. Koristiti sintetičke testove; ne praviti realnu porudžbinu bez odobrenja. Purchase označava primljenu porudžbinu, ne potvrđenu naplatu.
6. Periodično uporediti Meta Ads Manager, GA4 i stvarne statuse porudžbina. Nije potrebno menjati aktivni oglas.

## Povratak

Pixel se deaktivira postavkom `metaEnabled: false` i objavom nove verzije config-a; eksterni skript se ne učitava kada je isključen. Za povratak celog izdanja primeniti postojeću proceduru rollback; prethodno evidentirani događaji nisu prepreka i ne menjaju zalihe. Prava lica u vezi s podacima obrađuju se prema politici privatnosti; eventualni zahtevi za brisanje obuhvataju i opcione događaje izvora.

## Testovi

`node --test tests/marketing-attribution.mjs` (sintetički Pixel bez mreže; SQLite izolacija, validacija, duplikati, otpornost na grešku zapisivanja, saglasnost i povlačenje, TTL, UTM i neoznačen izvor). Glavni release gate izvršava i postojeće testove kompletnog checkout i admin toka. Prijem stvarnih Meta događaja nije potvrđen dok nije kreiran i konfigurisan Pixel ID.

## GA4 — kontrola toka kupovine

Novi ekran nudi ravnopravne izbore „Samo neophodni“, „Prihvati samo analitiku“ i opciono pojedinačna podešavanja. Nema unapred označenih saglasnosti, slanja prethodnih poseta niti automatskog marketing pristanka. Analitika i atribucija marketinga ostaju nezavisne.

U GA4 napraviti otvoreni funnel (ili prvi korak sa uslovom view_item_list OR view_item): view_item_list / view_item → add_to_cart → view_cart → begin_checkout → add_shipping_info → checkout_submit → purchase. Katalog omogućava direktno dodavanje bez stranice proizvoda. view_shipping_cost ima stage (cart/checkout), shipping i order_total. checkout_error sadrži samo dozvoljenu kategoriju razloga i stage; nema teksta greške ili podataka kupca. Prikaz/dostava mogu se ponoviti u novoj stranici; begin_checkout se deduplikuje za isti sadržaj korpe u sesiji tek nakon pristanka.

purchase znači uspešno primljenu porudžbinu, ne naplaćenu. Transakcijski ID je serverski ID; value je roba, shipping je dostava, order_total je ukupno. Događaj se šalje posle prihvatanja servera sa rezervnim pokušajem na odgovarajućoj stranici zahvalnosti (isti ID, najviše 15 min, samo uz postojeću saglasnost). Callback označava obradu taga, ne garantuje prijem u GA4; GA4 koristi isti transaction_id za deduplikaciju. Blokatori/mreža i odbijanje saglasnosti mogu smanjiti broj.

Panel: „Analiza kampanje“ zahteva potpun rezultat lista (bez drugih filtera, datumi u UTC), tačan plaćeni izvor i UTM kampanju. Trošak kampanje i broj poseta unose se ručno. Odvojeni prijem, potvrda, isporuka i naplata; ROAS je naplaćena roba bez dostave / trošak u istoj valuti, nije profit. Neoznačene istorijske kampanje i odbijena saglasnost ne mogu se pripisati retroaktivno.

Regresija: postojeći marketing-attribution test uključuje analytics-funnel; storefront-availability-browser proverava sintetički GA tag bez spoljne mreže na desktopu/mobilnom, iznose, ID/deduplikaciju i odsustvo ličnih podataka. Produkcijski DebugView proveriti nakon objave, bez stvaranja stvarne porudžbine.
