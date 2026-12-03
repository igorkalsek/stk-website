# DEV-037 — Skupaj za več teka

Status IN_PROGRESS. Spletna in API sprememba se pregledujeta skupaj.

Obstoječa kartica na naslovnici še vedno uporablja javni Master in `/?spotlight=1` prek istega Workerja. Splet ponovno preveri identiteto, potrjenost, vidnost, datum, edinstvenost vrstice in pri sodelovanju največ sedem vključujočih koledarskih dni v časovnem pasu Europe/Ljubljana. Ob izteku, izključitvi ali neveljavnem ročnem izboru uporabi obstoječi tedenski izbor. Če ni preverljivega kandidata, kartico skrije.

Vsi načini uporabljajo kartico z naslovom »V ospredju« v SL in »Spotlight« v EN.

| Vrednost | Dodatna oznaka SL | Dodatna oznaka EN |
| --- | --- | --- |
| `automatic`, `editorial` | Brez oznake | Brez oznake |
| `collaboration`, `sponsored` | Oglas · Naročnik: [naziv] | Ad · Advertiser: [name] |
| `partner` | Redni izbor | Redni izbor |

Naročnik je preverjeni javni naziv iz `STK_SPOTLIGHT_CONTROL`. Pri manjkajočem ali neveljavnem nazivu se uporabi redni izbor. Obstoječi odgovor v1 z zastarelim `partner` ne zagotavlja tega podatka, zato se varno vrne na redni izbor. Za nove aktivacije veljata `collaboration` in `sponsored`.

## Pravna podlaga

Dogovorjena delitev profila ali povezava je protistoritev za oglasni prostor. ZMed-1 v 3. členu med nadomestili izrecno vključuje kompenzacijo v blagu ali storitvah, 55. člen pa zahteva, da je oglas prepoznaven in se razloči od uredniške vsebine. 41. člen ZVPot-1 zahteva prepoznavnost oglasa in naročnika, 51. člen pa prepoveduje prikrito plačano promocijo v programskih vsebinah. Enaka oznaka je zato utemeljena, kadar sta oba termina oglasni prostor za dogovorjeno protistoritev ali plačilo. Sodba C-371/20 podobno obravnava nedenarno nadomestilo pri uredniških objavah, kadar ima premoženjsko vrednost in je neposredno povezano z objavo. [ZMed-1](https://pisrs.si/pregledPredpisa?id=ZAKO8930), [ZVPot-1](https://pisrs.si/pregledPredpisa?id=ZAKO7054), [C-371/20](https://eur-lex.europa.eu/legal-content/SL/TXT/?uri=CELEX%3A62020CJ0371).

Pred produkcijsko aktivacijo potrdite uporabo ZMed-1 za STK in razvrstitev kartice kot oglasa. 55. člen za druge vrste plačanih objav zahteva »plačana objava«, za naročene neodplačne objave pa navedbo neodplačnosti. Oba primera zahtevata tudi naročnika. Nobene izmed teh dveh vrst ne aktivirajte s trenutnim prikazom.

## Primerjalni posnetki

Playwright prikaže isti testni tek v vseh načinih. Pri obeh oglasih uporabi isti sintetični naziv naročnika. Pri vseh treh širinah sta oglasna posnetka slikovno enaka. Običajna kartica ima enako velikost in prazen prostor na mestu oznake. Daljši nazivi se prelomijo v več vrstic.

| Širina | Primerjava SL in EN |
| --- | --- |
| 390 px | [Samodejni izbor, vzajemni in plačljivi oglas](evidence/dev037-final/spotlight-390.png) |
| 768 px | [Samodejni izbor, vzajemni in plačljivi oglas](evidence/dev037-final/spotlight-768.png) |
| 1440 px | [Samodejni izbor, vzajemni in plačljivi oglas](evidence/dev037-final/spotlight-1440.png) |

## Uvedba in povrnitev

1. Po odobritvi najprej uvedite Apps Script na obstoječi deployment z neaktivno nastavitvijo. Preverite `selection: null` in javni Master za obe leti. Worker ostane na trenutni različici.
2. Po odobritvi objavite splet. Preverite naslovnico SL/EN in samodejni izbor ter obe strani za organizatorje. Novi splet podpira prejšnjo pogodbo v1 in pri zastarelem `partner` uporabi redni izbor. Prejšnji splet obe novi vrsti obravnava kot neveljaven ročni izbor in uporabi tedenski izbor.
3. Šele po ločeni odobritvi uporabite obstoječi `STK_SPOTLIGHT_CONTROL`. Za prekinitev nastavite `enabled=NE` in osvežite naslovnico. Vsako objavo kode je mogoče ločeno povrniti na prejšnjo preverjeno različico. Med povrnitvijo naj bosta nova načina izključena.

Splet ohrani iste povezave do tekov, dogodke analitike in obstoječe sprožilce ponovnega preverjanja. Promocijska stran uporablja `mailto` in izvorni HTML `details`. Sodelovanje ne uvaja novega zahtevka, odvisnosti, storitve ali stalnega stroška. Operativno delo je preverjanje identitete, termina in javne oznake ob vsaki ročni izbiri.

[Povezani API Draft PR in operativna navodila](https://github.com/igorkalsek/stk-apps-scripts/pull/139).
