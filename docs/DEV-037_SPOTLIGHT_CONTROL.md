# DEV-037 — Skupaj za več teka

Status IN_PROGRESS. Spletna in API sprememba se pregledujeta skupaj.

Obstoječa kartica na naslovnici še vedno uporablja javni Master in `/?spotlight=1` prek istega Workerja. Splet ponovno preveri identiteto, potrjenost, vidnost, datum, edinstvenost vrstice in pri sodelovanju največ sedem vključujočih koledarskih dni v časovnem pasu Europe/Ljubljana. Ob izteku, izključitvi ali neveljavnem ročnem izboru uporabi obstoječi tedenski izbor. Če ni preverljivega kandidata, kartico skrije.

| Vrednost | Oznaka SL | Oznaka EN |
| --- | --- | --- |
| `automatic`, `editorial` | V ospredju · uredniški izbor | Spotlight · editorial pick |
| `collaboration` | Oglas · Promocijsko sodelovanje | Ad · Promotional partnership |
| `sponsored` | Oglas · Plačana objava | Ad · Paid placement |
| `partner` | V ospredju · sponzorirano | Spotlight · sponsored |

Pri novih promocijskih načinih je prikazan tudi javni naziv naročnika. Javna vrstica osnovnega Masterja nima tega polja, javni organizator iz dopolnilnih podatkov pa ni nujno naročnik. Vir je potrjen javni naziv v obstoječem kontrolnem listu. Razlog za izrecno oznako oglasa sta [41. člen ZVPot-1](https://pisrs.si/pregledPredpisa?id=ZAKO7054) in [55. člen ZMed-1](https://pisrs.si/pregledPredpisa?id=ZAKO8930). [Smernice Evropske komisije](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A52021XC1229%2805%29) pri uredniških objavah upoštevajo tudi nadomestilo z nedenarno vrednostjo. Pred uvedbo naj lastnik potrdi uporabo ZMed-1 za STK in izbiro oznak, zlasti razliko med dogovorjenim oglasom, plačano objavo in neodplačno objavo.

## Uvedba in povrnitev

1. Po odobritvi najprej uvedite Apps Script na obstoječi deployment z neaktivno nastavitvijo. Preverite `selection: null` in javni Master za obe leti. Worker ostane na trenutni različici.
2. Po odobritvi objavite splet. Preverite naslovnico SL/EN in samodejni izbor ter obe strani za organizatorje. Novi splet podpira prejšnjo pogodbo v1. Prejšnji splet obe novi vrsti obravnava kot neveljaven ročni izbor in uporabi tedenski izbor.
3. Šele po ločeni odobritvi uporabite obstoječi `STK_SPOTLIGHT_CONTROL`. Za prekinitev nastavite `enabled=NE` in osvežite naslovnico. Vsako objavo kode je mogoče ločeno povrniti na prejšnjo preverjeno različico. Med povrnitvijo naj bosta nova načina izključena.

Splet ohrani iste povezave do tekov, dogodke analitike in obstoječe sprožilce ponovnega preverjanja. Promocijska stran uporablja `mailto` in izvorni HTML `details`. Sodelovanje ne uvaja novega zahtevka, odvisnosti, storitve ali stalnega stroška. Operativno delo je preverjanje identitete, termina in javne oznake ob vsaki ročni izbiri.

[Povezani API Draft PR in operativna navodila](https://github.com/igorkalsek/stk-apps-scripts/pull/139).
