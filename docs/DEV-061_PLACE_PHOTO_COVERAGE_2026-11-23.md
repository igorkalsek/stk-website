# DEV-061 · samodejne podobe krajev pri tekih

## Zaključna evidenca po objavi – 24. 11. 2026

**Tehnično stanje:** `MERGED / PRODUCTION_VERIFIED`. Spodaj ohranjeno poročilo za #288 je zgodovinski posnetek priprave na objavo 23. 11. 2026. Takratni status `PENDING_OWNER_REVIEW`, opis manjkajoče slike pri Kranju in meritve pred združitvijo **niso opis aktualne produkcije**.

- [#288](https://github.com/igorkalsek/stk-website/pull/288) je vzpostavil enotno dedovanje po nedvoumnem ujemanju kraja in regije. Izrecne vezave in izključitve imajo prednost. Tedaj je bilo ohranjenih vseh 172 predhodnih povezav in dodanih 67 (skupaj 239 od 378 javnih izdaj v posnetku).
- [#289](https://github.com/igorkalsek/stk-website/pull/289) je dodal šest potrjenih krajev k začetnim 84: v katalogu je **90 krajev**, po istih izvornih posnetkih pa je ocena pokritosti **247/378 izdaj (65,3 %)**. To **ni** nov popoln popis javnega koledarja na dan 24. 11. 2026. Osem novih izdaj in vseh 16 jezikovnih profilov je bilo preverjenih na produkciji.
- Kranj `2026!317` ohranja izrecno vezavo, `2026!320` pa podeduje **isto** fotografijo kraja; prikaz je bil preverjen v SL in EN. Prihodnje javne izdaje, tudi 2028+, sliko podedujejo ob enoličnem ujemanju, ko spletna stran podpira to leto.
- [#291](https://github.com/igorkalsek/stk-website/pull/291) je izboljšal prikaz fotografij, [#296](https://github.com/igorkalsek/stk-website/pull/296) pa jih je na profilih prestavil neposredno pod vrhnji sklop podatkov; sprememb Master/API, GPX, lokacij ali identitet tekov ni bilo. Skupno obvestilo o AI-upodobitvah in virih ostaja na skupnem mestu brez ponavljajočih se oznak pri posameznih slikah.
- **Preostanek:** ob zaključku #289 je ostalo dokumentiranih 35 zadržanih/dvoumnih izdaj iz izhodiščnega posnetka. Selektivno dodajanje manjkajočih fotografij je lahko ločena uredniška odločitev **znotraj DEV-061**, ni pa potrebno za zaključek sistemskega popravka. Odprta licenčna vprašanja ostajajo predmet zasebne evidence; objava ni avtomatična potrditev licenčne presoje.

**Administrativno:** tehnični del DEV-061 je zaključen. Formalna oznaka v razvojnem backlogu mora biti usklajena ločeno; ta dokument je ne nadomešča. Za to dokumentacijsko uskladitev niso potrebne spremembe kode, WebP ali ponovna produkcijska gradnja.

## Izvorni pregled sistemskega popravka #288 (23. 11. 2026)

**Status ob pripravi:** `PENDING_OWNER_REVIEW` · **Datum pregleda:** 23. 11. 2026

Katalog 84 upodobitev je objavljen prek #284. [PR #286](https://github.com/igorkalsek/stk-website/pull/286) je v `main` (`accded1`) dodal miniature v Iskalnik in Načrt ter izrecno povezavo za `2026!317`. Pred popravkom je bila na produkcijskem profilu podoba prisotna za 29. november, za 20. december pa je manjkala, čeprav imata oba teka zapis Kranj, Gorenjska. [29. november](https://tekaski-koledar.si/tek/2026/r000317-zimska-tekaska-runda-kanjon-kokre/) · [20. december](https://tekaski-koledar.si/tek/2026/r000320-zimska-tekaska-runda-kanjon-kokre/)

Med odprtimi PR-ji je [#287](https://github.com/igorkalsek/stk-website/pull/287) dokumentacijski zaključek objave #284 in #286. Pregledane so bile tudi odprte veje #237, #247, #266 in #279. Ta zapis dopolnjuje [evidenco predogleda 84 krajev](DEV-061_84_PLACE_PREVIEW_2026-11-22.md).

## Pokritost javnih izdaj

Za primerjavo sta uporabljena javna posnetka Workerja `2026-11-23 10:22:05` in `10:22:08` po lokalnem času. V pregled je vključena vsaka izdaja, za katero spletna stran zgradi javni profil. Primerjava bere dejanski HTML obeh gradenj v SL in EN ter za vsak profil preveri izbrani WebP. Ohranjene so vse obstoječe ujemajoče se upodobitve. [Worker 2026](https://stk-master-api.igor-kalsek.workers.dev/?year=2026) · [Worker 2027](https://stk-master-api.igor-kalsek.workers.dev/?year=2027)

| Leto | Vrstic Workerja | Javne izdaje | S podobo pred | Brez podobe pred | Nove povezave | S podobo po | Brez podobe po | Za pregled | Kraja ni v katalogu |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026 | 320 | 301 | 112 | 189 | 62 | 174 | 127 | 28 | 99 |
| 2027 | 77 | 77 | 60 | 17 | 5 | 65 | 12 | 7 | 5 |
| Skupaj | 397 | 378 | 172 | 206 | 67 | 239 | 139 | 35 | 104 |

Kategorija »Za pregled« vključuje dokumentirane izjeme, neenolična imena, širša območja ter sestavljene ali čezmejne lokacije. Štetje je po izdajah. Vsaka izdaja ima dva jezikovna profila.

## Nove samodejne povezave

| Podoba | Izdaje (leto in vrstica javnega Masterja) |
| --- | --- |
| Brdo pri Kranju | `2026!213` |
| Celje | `2026!85`, `2026!91`, `2026!93`, `2026!102`, `2026!165`, `2026!197`, `2026!236`, `2026!257` |
| Kočevje | `2026!119` |
| Kranj | `2026!65`, `2026!234`, `2026!318`, `2026!320`, `2026!321`, `2027!75`, `2027!77`, `2027!78`, `2027!79` |
| Ljubljana | `2026!13`, `2026!24`, `2026!71`, `2026!86`, `2026!88`, `2026!96`, `2026!101`, `2026!108`, `2026!110`, `2026!115`, `2026!123`, `2026!205`, `2026!211`, `2026!222`, `2026!249`, `2026!250`, `2026!277`, `2026!281`, `2026!283`, `2026!285`, `2026!286`, `2026!287`, `2026!291`, `2026!302`, `2026!304` |
| Maribor | `2026!21`, `2026!27`, `2026!55`, `2026!112`, `2026!143`, `2026!147`, `2026!150`, `2026!191`, `2026!280`, `2027!70` |
| Ormož | `2026!53`, `2026!163` |
| Velenje | `2026!226` |
| Zagorje ob Savi | `2026!177` |
| Žalec | `2026!5`, `2026!10`, `2026!19`, `2026!28`, `2026!35`, `2026!43`, `2026!130`, `2026!282`, `2026!306` |

Kranj `2026!317` obdrži izrecno povezavo. Novi povezavi za Dražgoše in Vrbo uporabljata kraj Kranj, ki ga Master in organizator navajata kot izhodišče obeh tras. Različici »Kranj / Sv. Jošt« in »Brdo« ostajata v pregledu. [Razpis zimske tekaške runde](https://slo12.run/razpis-in-tockovnik/)

Pregledani natančni zapisi prizorišč vključujejo Koseški bajer, Tivoli, Kalvarijo, Visto, Rudniško jezero in Savinjsko nabrežje. Obstoječi izrecni vezavi za smučišče Gače in kvalificirani zapis Ribčevega Laza podpirata tudi natančno ponovno uporabo teh zapisov. [Koseški bajer](https://www.ljubljana.si/sl/vizija-ljubljane/projekti-mol/vsi-projekti/koseski-bajer-z-okolico) · [Tivoli](https://www.ljubljana.si/sl/ljubljana/zelena) · [Kalvarija](https://www.visitmaribor.si/si/kaj-poceti/znamenitosti/5210-) · [Vista](https://www.velenje.si/prireditveni-prostor-ob-jezeru-dobil-svoje-ime-vista-park-z-razgledom/) · [Rudniško jezero](https://www.kocevsko.com/sl/zgodbe/ribolov-kocevsko-jezero) · [Savinjsko nabrežje](https://www.visitcelje.eu/sl/izdelek/mountain-bike-route-along-the-savinja-river-celje-zalec/)

## Zadržani primeri

| Primer | Izdaje | Razlog |
| --- | --- | --- |
| Ptuj | `2026!141` | Neuradna in skrita vrstica. Pravilno objavljena prihodnja izdaja s krajem Ptuj, Podravska lahko podobo podeduje. |
| Križe (Tržič) | `2026!106`, `2027!35` | Master navaja Križe. Razpisa umeščata prireditev v Tržič in Zavetišče v Gozdu. [2026](https://protime.si/wp-content/uploads/2025/11/5.-Kriska-gora-trail-razpis_V2.pdf) · [2027](https://protime.si/dogodek/6-kriska-gora-trail-2027/) |
| Markovci | `2026!78`, `2026!80`, `2027!43`, `2027!45` | Markoton je povezan z Bukovci. Za `2027!45` je navedba občinsko široka. Pri zapisu Markovci je potrebna izrecno preverjena izdaja. [10. Markoton](https://www.markovci.si/dogodek/1220835) · [Organizator](https://markoton.si/) |
| Cerknica | `2026!155` | Prizorišče je Cerkniško jezero. Slivnica ima v katalogu ločeno upodobitev in obdrži svoje povezave. [Predhodni pregled](DEV-061_84_PLACE_PREVIEW_2026-11-22.md#pregled-povezav) |
| Sevnica | `2026!84` | Tek na Lisco se začne v Orehovem. [Organizator](https://gorskiteknalisco.si/) |
| Portorož, Kamnik, Novo mesto, Žalec, Velenje | `2026!25`, `2026!58`, `2026!59`, `2026!79`, `2026!203`, `2026!224`, `2026!308` | Izrecne izključitve za Sečo, Stahovico, Veliko planino, Mekinje, Stopiče, Vrbje in Škalsko jezero. |
| Druga nejasna in širša prizorišča 2026 | `2026!8`, `2026!11`, `2026!12`, `2026!16`, `2026!18`, `2026!29`, `2026!33`, `2026!41`, `2026!42`, `2026!44`, `2026!52`, `2026!125`, `2026!126`, `2026!127`, `2026!288`, `2026!295` | Gorska prizorišča, kraj brez enoličnega dopolnila, sestavljen ali širši zapis in večkrajevne trase. |
| Druga širša prizorišča 2027 | `2027!3`, `2027!4`, `2027!5`, `2027!8` | Večkrajevni tek, čezmejni trasi ali širše območje. |

Solkan `2026!256` ostane potrjena izjema kljub zapisu Nova Gorica. Ohranjene so tudi točno potrjene stare povezave z odstopajočo regijo, denimo Podbrdo in Radlje ob Dravi. Samodejno pravilo uporablja po eno preverjeno regijo za vsak kraj.

## Pravilo in vzdrževanje

1. Prednost ima natančna vez DEV-061 po letu, vrstici, datumu, izvirnem nazivu, kraju in regiji. `placeId: null` z razlogom izključi izdajo. Neusklajen posnetek zahteva pregled.
2. Sledi potrjena obstoječa vez DEV-056. Konflikt med preverjenim krajem in samodejnim kandidatom zahteva pregled.
3. Preostale izvedbe uporabijo enolično kombinacijo preverjenega kraja ali kvalificiranega zapisa z njegovo regijo. Primerjava upošteva velikost črk, robne presledke, kanonični Unicode in znano različico zapisa regije »Jugovzhodna Slovenija«. Izvorni naziv teka ne sodeluje pri iskanju kraja.
4. Profil, naslovnica, Iskalnik in Načrt uporabljajo isti izbirnik. Pri samodejni povezavi nova javna izdaja podeduje podobo brez dodatne vrstice. To velja tudi za 2028 in pozneje, ko spletna stran omogoči posamezno leto. Uporabljajo se lokalne datoteke WebP in obstoječa pojasnila. Iskalnik in Načrt nalagata miniature ob približanju vidnemu delu strani.

## Preverjanje prikaza in hitrosti

- `npm test` je uspešno izvedel 1.015 testov. Lokalna gradnja je preverila 756 profilov. Ciljni Chromium pregled je uspešno izvedel 110 testov pri širinah 390, 768 in 1440 px v SL/EN. Ločeni preizkus Iskalnika z vključenim DEV-056 je uspešno izvedel 18 testov.
- Iskalnik je po prikazu naslednjih 30 rezultatov takoj prikazal pravilne sličice v novih karticah, dejanske prenose slik pa je odložil do bližine vidnega polja. Število klicev Workerja je med prikazom naslednjih rezultatov ostalo enako. Načrt je zadržal podobe pri neusklajenih shranjenih izdajah in podvojenih vrsticah.
- Pet lokalnih ponovitev na kombinacijo strani in širine (390 in 1440 px) z istima posnetkoma Workerja je dalo razlike median časa do pripravljenega prikaza od −10 do +12 ms. Mobilni Iskalnik je prešel s 75 na 79 ms. Primerjava stisnjenega HTML in modulov doda približno 3,5 kB na Iskalniku in 12,3 kB v Načrtu pred slikami. Profil nove izdaje je zahteval eno obstoječo WebP (115.638 B), Načrt eno miniaturo (14.560 B). Iskalnik je v prvem zaslonu zahteval enako število slik kot `main`.
- Pri zakasnjenem dekodiranju WebP je rezerviran okvir ohranil mere. Največji seštevek zabeleženih premikov v kratkem mobilnem vzorcu je bil na profilu 0,000 → 0,015, v Iskalniku 0,296 → 0,296, v Načrtu 0,796 → 0,779 in na naslovnici 0,192 → 0,192. Meritev vključuje začetni izris vsebine po API-ju, ki v Iskalniku in Načrtu povzroča premike že na `main`. Gre za lokalne laboratorijske meritve.
- Širši brskalniški nabor je na obeh gradnjah pokazal občasno podvojen začetni klic statistike naslovnice in občutljiv odčitek širine pri prehodu s profila v Iskalnik. Izolirana ponovitev s končno gradnjo na angleškem profilu pri 390 px je uspela. Ločeni sintetični preizkus DEV-056 je na obeh gradnjah odčital devet kontrol namesto deset.

## Stabilizacija PR #288

- Trije preizkusi `home-spotlight` pri 390 px so v GitHub CI izmerili vrh prve kartice pri 900,609375 px ob meji 900 px. Lokalna primerjava odmikov 8 px in 0 px je pri obeh jezikih in obeh načinih izbire izmerila razliko natanko 8 px. Odstranitev pravila bi ponovno uveljavila osnovni odmik 12 px. Zato je odmik nad seznamom z miniaturami zmanjšan z 8 na 4 px, meja preizkusa pa ostaja pri 900 px. V 12 končnih lokalnih meritvah je bil največji odčitek 894,609375 px. [Dnevnik CI](https://github.com/igorkalsek/stk-website/actions/runs/45152966176/job/137618700578)
- Angleški preizkus `home-stats` pri 320 px je na nespremenjenem `main` (`accded1`) pri 23 od 100 ponovitev s štirimi vzporednimi delavci izmeril dva začetna zahtevka za podatke 2027. Števci so bili `[2, 1, 1]` namesto `[1, 1, 1]`, enako kot na glavi osnutka pred popravkom. DEV-037 ostaja zunaj obsega tega popravka. [Dnevnik CI](https://github.com/igorkalsek/stk-website/actions/runs/45152965999/job/137618699442)

## Ponovitev pregleda in povrnitev

Po izdelavi lokalne gradnje iz osnovnega `main` in gradnje iz osnutka PR ter po `npm test` zaženi spodnji ukaz s posnetkoma javnega Workerja, uporabljenima za gradnji. Izhod JSON vsebuje stanje vsake izdaje in razloge za zadržane primere.

```sh
node scripts/dev061-place-photo-coverage.mjs BASELINE_DIST PREVIEW_DIST MASTER_2026_JSON MASTER_2027_JSON
```

Popravek je mogoče v celoti povrniti z revertom commita tega PR-ja. Posamezno samodejno povezavo se zadrži z izrecno izključitvijo izdaje. Lastnik lahko za vse prihodnje izdaje nekega kraja odstrani možnost dedovanja z umikom polja `masterRegion`. Evidenca licenčne triaže za obstoječe podobe velja tudi za razširjeno uporabo.

## Nadaljevanje po #288: šest objavljenih novih krajev prek #289 (23. 11. 2026)

**Status nove serije: MERGED / PRODUCTION_VERIFIED.** Lastnik je po pregledu izvirnik/AI izrecno odobril šest fotografij in nato objavo. [PR #289](https://github.com/igorkalsek/stk-website/pull/289) je bil 23. 11. 2026 združen v `main` kot `3c1421ba6f5bb402719256238f6e7f43e02db9b9`; samodejni Cloudflare Pages deploy je uspel. Katalog je razširjen s 84 na **90 objavljenih krajev**. Ta razdelek dopolnjuje zgornje zgodovinsko poročilo po #288; Griže in Stahovica ostaneta izključena iz te serije.

| Kraj / ID | Master regija | Javne izdaje s povezano sliko | Izvirna fotografija, avtor in licenca |
| --- | --- | --- | --- |
| Križ pri Sežani / Q554106 | Obalno-kraška | `2026!36`, `2027!19` | [Križ pri Sežani.jpg](https://commons.wikimedia.org/wiki/File:Kri%C5%BE_pri_Se%C5%BEani.jpg), Bojan Marušič, CC BY-SA 4.0 |
| Spodnje Gameljne / Q2137130 | Osrednjeslovenska | `2026!240`, `2027!37` | [Cerkev sv. Lenarta, februar 2026](https://commons.wikimedia.org/wiki/File:Cerkev_sv._Lenarta,_Spodnje_Gameljne,_februar_2026.jpg), A09, CC BY-SA 4.0; cerkev je lokalna znamenitost, ne aerial |
| Senožeče / Q1005169 | Obalno-kraška | `2027!12` | [Senozece1.JPG](https://commons.wikimedia.org/wiki/File:Senozece1.JPG), Sl-Ziga, javna domena |
| Bohinjska Bistrica / Q684125 | Gorenjska | `2026!38` | [3140bohinjskaBistricaFromAbove.jpg](https://commons.wikimedia.org/wiki/File:3140bohinjskaBistricaFromAbove.jpg), David Edgar, CC BY-SA 3.0; ID naselja, ne istoimenske železniške postaje |
| Preddvor / Q1970070 | Gorenjska | `2026!98` | [Preddvor.JPG](https://commons.wikimedia.org/wiki/File:Preddvor.JPG), Mich973, CC BY-SA 3.0; izbrana panorama namesto meglene zimske fotografije |
| Cerkno / Q143742 | Goriška | `2026!176` | [Pogled na Cerkno iz poti na Zakriž.jpg](https://commons.wikimedia.org/wiki/File:Pogled_na_Cerkno_iz_poti_na_Zakri%C5%BE.jpg), Bojan Marušič, CC BY-SA 4.0; ID naselja, ne občine |

Vseh šest novih podob izhaja iz AI-rekonstrukcij konkretnih realnih fotografij. Za izvorne fotografije veljajo pripisane licence in zahteve glede priredb. V `AboutPrivacyContent.astro` so navedene v obstoječem skupnem razdelku virov; nobene nove oznake ali ponavljajočega se besedila pod posamezno podobo ni. Interna primerjava izvirnik/AI je na voljo v zasebnem DEV-061 uredniškem poročilu z dne 23. 11. 2026.

**Obseg kode:** šest novih kataloških zapisov z natanko eno regijo, 12 lokalnih datotek WebP in razširjena atribucija; obstoječa implementacija avtomatskega ujemanja ostane nespremenjena. Profilne datoteke: 960 × 540 in največ 160.264 B. Miniature: 320 × 180 in največ 16.396 B. Brez dodatnih zunanjih zahtevkov, novih storitev ali vpisov v `place-ai-edition-bindings.json`. Za nove izdaje z istim natančnim krajem/regijo (tudi v 2028+) ni potreben nov ročni zapis. Obstoječe izključitve in 35 nerešenih izdaj ostanejo nedotaknjene.

**Preverjen učinek objave:** na produkciji vseh osem ciljnih javnih izdaj (5 × 2026 in 3 × 2027) prikazuje ustrezno novo fotografijo; vseh 16 profilov SL/EN vrne HTTP 200. Preverjena sta tudi ohranitev fotografije Kranja pri `2026!320` in dopolnitev skupnega seznama virov. GitHub Actions za #289: Cloudflare Pages, regresija in brskalniški testi **PASS** (enkratni nestabilni test števila začetnih zahtevkov je pri ponovitvi prestal); lokalno `npm test` **1017/1017 PASS** in `npm run build` **PASS**. Po enakih dokumentiranih Master posnetkih bi bila pokritost 247/378 (65,3 %) oziroma v 2027 68/77 (88,3 %); to ni nov neodvisen popis vseh produkcijskih izdaj. Terenskih metrik CLS/LCP po objavi še ni. Sprememba ne posega v Master/API, GPX, lokacije, identitete ali 35 zadržanih primerov. V primeru dokazljive regresije je integracijo #289 mogoče povrniti brez spreminjanja predhodno potrjenih 84 podob.
