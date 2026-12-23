# AUD-STR-01 / AUD-PRD-02 · Štarti po disciplinah

## Zapis za urednike

V `opombe_javne` dodaj program v eno samostojno zadnjo vrstico. Vrstico začni z `Štarti: `, discipline loči s podpičjem, polja pa z znakom `|`.

```text
Štarti: Naziv | N km | LLLL-MM-DD HH:MM [| N m+] [| vrsta]; Naziv | N km | LLLL-MM-DD HH:MM
```

Oglati oklepaji označujejo neobvezni polji in se pri vnosu izpustijo. Razdalja je v kilometrih z decimalno vejico ali piko. Vzpon je celo število v metrih. Vrsto izberi med `pohod`, `otroški tek`, `družinski tek` in `dvojice`. Pri običajni tekaški disciplini jo izpusti. Za vsako disciplino vpiši svoj zapis, tudi pri skupni uri ali enaki razdalji. Naziva ne ponovi in v njem ne uporabljaj ločil `|` ali `;`.

Vpiši vsaj dve disciplini, vse razdalje v polju `razdalje_km` in samo preverjene datume ter lokalne ure. Dodatne razdalje so dovoljene za izrecno označene pohode, otroške in družinske teke. Datum prvega štarta se mora ujemati z datumom izvedbe v Masterju. Program lahko zajema največ tri zaporedne koledarske dni od tega datuma, vključno z dnevom izvedbe. Organizatorjev zapis petek ob 24.00 pomeni soboto ob 00:00 in se tako tudi vnese. Časovni razpon, okvirna ura ali dve nasprotujoči si razdalji ostanejo v običajni opombi. Podatke o prijavi, lokaciji in spremljevalnem programu pusti nad vrstico. Iz običajne opombe odstrani podvojene ure, ko v končni program ročno preneseš vse ustrezne štarte.

Primer za lokalni pregled, sestavljen po [razpisu ŠRD Kras](https://www.srd-kras.si/trail-2027).

```text
Štarti: Otroški tek | 0,4 km | 2027-03-07 09:30 | otroški tek; Trasa 2 | 19,5 km | 2027-03-07 10:00 | 390 m+; Trasa 1 | 12,3 km | 2027-03-07 10:30 | 174 m+
```

## Preverjeni primeri

- **2027!19 · Trail po kraških klancih.** Master navaja glavni razdalji 12,3 in 19,5 km. Otroški tek na 400 m je potrjen v javni opombi in razpisu.
- **2027!38 · Trail Maribor.** Program in Master se ujemata za 100 km ob 00:00, 30 in 50 km ob 08:00 ter 8 in 15 km ob 11:00, vse 12. 6. 2027. Pohodništvo ima odprt časovni razpon. Nočni tek Maribor je ločen dogodek v STK. [Uradni program](https://trailmaribor.eu/info/)
- **2027!2 · Knap Trail.** Master in razdelki o razdaljah, ceniku ter opremi v razpisu uporabljajo 50 km. Isti razpis v nekaterih postavkah navaja 51 km, enako podrobnosti trase in seznam disciplin pri Protime. Čas 07:00 je potrjen, za strukturiran zapis pa je potrebna enotna potrjena razdalja. Disciplini na 16 km sta posamični tek in dvojice, obe ob 10:30. [Razpis](https://www.knaptrail.si/razpis-tekmovanja-2027/) · [Trasa T’ Douga](https://www.knaptrail.si/razdalje/t-douga/) · [Protime](https://protime.si/dogodek/knap-trail-2027/)
- **K24, Trail Celje in Podbrdo.** Njihove trenutne javne opombe ostanejo v obstoječem prikazu. Večdnevni prikaz se lahko preveri s sintetičnim zapisom v lokalnem buildu.

## Stanje uvedbe (24. 11. 2026)

- [#293](https://github.com/igorkalsek/stk-website/pull/293) (mobilni pilot Čaven/Velenje) in [#294](https://github.com/igorkalsek/stk-website/pull/294) (splošni zapis `Štarti:`) sta združena na `main` (`fd7d42b` in `d48ab9a`) ter produkcijsko objavljena. To ni več čakajoči Draft PR ali predlog za uvedbo.
- Z uradnimi viri je bilo za leto 2027 posamično preverjenih in v Master `opombe_javne` vnesenih šest programov s skupno 30 štarti: `2027!11` Maraton treh src, `2027!13` Tek štirih srčnih mož, `2027!28` Trail Ljubljana, `2027!36` Snežnik Trails, `2027!40` RIBN’CA Trail in `2027!46` NLB Ljubljanski maraton – sobotni teki. Po odobrenem enkratnem rebuild-u (Cloudflare Pages `153f2fc9-5366-4e87-bd29-340a117ee390`) so bili preverjeni javni profili SL/EN in koledarski izvozi; 390-px vizualnega pregleda **tega novega paketa** ne štej za opravljenega.
- Uredniški postopek za prihodnje osvežitve je v **STK Operations**, `references/calendar-refresh.md` in `references/data-contracts.md`. Pravila spodaj ostajajo kanonična za natančno sintakso.

## Operativni postopek pri novih in osveženih tekih

1. Pri novih, bistveno spremenjenih ali časovno bližnjih tekih odpri uradni program **točne izvedbe** in preveri poimenovane štarte, razdalje, datume, ure in vir. Če programa še ni, lahko tek normalno ostane v koledarju brez vrstice `Štarti:`; ni potrebe po sistematičnem ponovnem preverjanju nespremenjenih oddaljenih izvedb.
2. Če so vsaj dve disciplini in **celoten primeren program** potrjeni, posodobi zadnjo vrstico `opombe_javne` po zgornjem kontraktu. Posebej preveri discipline z enako razdaljo ter morebitne otroške/pohodne štarte. Ob neskladju, nejasnem času ali spremembi razpisa obdrži navadno razlago in označi za **REVIEW**; ne ugibaj in ne kopiraj ur iz prejšnjih let.
3. Za vse spremembe veljajo varni **DIRECT + read-back**, preverjanje identitete leto + Master vrstica, obvezni izvedeni/javni podatki in po potrebi `CHANGE_LOG`; `UVOZ_*` ostaja ustavljen. Po ločeni odobritvi javnega osveževanja izvedi največ en rebuild za paket in preveri SL/EN, telefon/namizje, koledarske povezave ter nadzorni dogodek z nedvoumnim časom (DEV-064). Ocena za potrjen program je 5–10 minut na izvedbo in ponovni pregled ob spremembi razpisa.

Razčlenjevalnik zavrne celoten seznam ob neveljavni vrstici ali neskladju z datumom oziroma razdaljami Masterja. Profil ohrani izvorni zapis in razdalje. Običajna pojasnila o otroškem ali družinskem programu se lahko izpišejo v družinskem razdelku, kjer so prikazana samo enkrat. Če je v opombah vrstica `Štarti:`, se splošna ura skrije tudi ob zavrnjenem zapisu. Google Calendar, Outlook in iCal izvozijo celodnevni vnos za datum izvedbe.

Pravilno oblikovanega, a vsebinsko zastarelega podatka o uri ali manjkajoče discipline z enako razdaljo brez zunanjega vira razčlenjevalnik ne more prepoznati. Če se razpis spremeni in je urnik začasno nejasen, urednik povrne običajno javno opombo. V primeru regresije se prikaz povrne z revertom združene spremembe druge faze; pred revertom preveri pozneje vnesene zapise, saj se bodo v starejši različici prikazali kot navadno besedilo. Povrnitev podatkov se opravi ločeno, samo za konkretne preverjene vrstice.

## Razširitev: enoten premium program tudi ob delnih podatkih

Za nove in osvežene izvedbe od 2027 naprej je zgornji program na profilu prednostni prikaz preverjenih disciplin, razdalj, datumov, štartov in višincev. Stari popolni zapis `Štarti:` ostane nespremenjen. Ko posamezni **trenutno uradno potrjeni** podatki še ne pokrivajo vseh disciplin oziroma je ura okvirna, uporabi ločen, predstavitveni zapis v zadnji vrstici istega polja O:

```text
Program disciplin: Ime | 10 km | 2027-03-07 10:00 | 390 m+; Ime druge discipline | 20 km | 2027-03-07; Otroški tek | | 2027-03-07 predvidoma 11:00 | otroški tek
```

Obvezna so prva tri polja (naziv, razdalja, datum/ura); neznano drugo ali tretje polje pusti prazno. Datum je največ dva dni po datumu dogodka; ura HH:MM je lahko natančna, `predvidoma HH:MM` ali `od HH:MM`. Pri slednjih prikaz izrecno označi negotovost oziroma začetek časovnega okna; ne uporabljaj ju kot potrjen individualni čas. Po želji dodaj `N m+`, `okoli N m+`, vrsto, `kraj: opis` ali `en: English name`. Pri sporni razdalji ali višincu polje izpusti in razlago pusti v prozi; ne pripisuj splošnega maksimuma posamezni trasi. Razdalje morajo ustrezati Masterju, razen izrecno označenih otroških, družinskih ali pohodnih disciplin. Nazivi morajo biti enolični, tudi za valove. Pri krožnih in časovnih tekih ne prikazuj dolžine kroga kot skupno razdaljo. Podatek o krogu/vzponu ohrani kot posebno pojasnilo.

Enostavni teki z eno razdaljo uporabljajo obstoječi Master čas, razdaljo in preverjeni višinski podatek. Pri več disciplinah ne ugibaj manjkajočih ur; preostale Master razdalje ostanejo vidne. Iz opomb odstrani le tiste ponovitve, ki so zanesljivo in brez izgube pomena prenesene zgoraj, ohrani pogoje, družinske ugodnosti, spore, časovne razpone in vire. Ne ustvarjaj programa iz starih/opisnih opomb avtomatsko. Ne spreminjaj F/G samo zaradi prikaza ter ohrani varen celodnevni izvoz za več različnih štartov. Pred objavo preveri SL/EN, telefon/namizje, razdalje in koledarske povezave. Če uradni podatki še niso objavljeni, ne blokiraj objave dogodka; dopolni ob naslednji redni osvežitvi.
