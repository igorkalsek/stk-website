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

## Uvedba in povrnitev

1. Odpravi padec profila EN pri 390 px v [#293](https://github.com/igorkalsek/stk-website/pull/293) in zaključi pregled pilota.
2. Po združitvi #293 prenesi samo commita druge faze na aktualni `main`, zamenjaj osnovo Draft PR na `main` in ponovi build ter pregled v brskalniku. Pri squash mergeu uporabi cherry-pick obeh commitov druge faze v njunem vrstnem redu na svežem `main`.
3. Urednik lahko po odobreni uvedbi posamično preveri program ob uradnem viru in ga vnese pri konkretni izvedbi. Ocena za potrjen program je 5–10 minut na izvedbo ter ponovni pregled ob spremembi razpisa.

Razčlenjevalnik zavrne celoten seznam ob neveljavni vrstici ali neskladju z datumom oziroma razdaljami Masterja. Profil ohrani izvorni zapis in razdalje. Običajna pojasnila o otroškem ali družinskem programu se lahko izpišejo v družinskem razdelku, kjer so prikazana samo enkrat. Če je v opombah vrstica `Štarti:`, se splošna ura skrije tudi ob zavrnjenem zapisu. Google Calendar, Outlook in iCal izvozijo celodnevni vnos za datum izvedbe.

Pravilno oblikovanega, a vsebinsko zastarelega podatka o uri ali manjkajoče discipline z enako razdaljo brez zunanjega vira razčlenjevalnik ne more prepoznati. Če se razpis spremeni in je urnik začasno nejasen, urednik povrne običajno javno opombo. Po morebitni uvedbi se sprememba povrne z revertom združene spremembe druge faze. Pred revertom preveri pozneje vnesene zapise, saj se bodo v starejši različici prikazali kot navadno besedilo.
