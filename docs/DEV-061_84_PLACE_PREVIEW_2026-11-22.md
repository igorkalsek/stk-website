# DEV-061 · prva objava 84 krajev in zgodovinski predogled

Ta dokument beleži **prvo izdajo kataloga z 84 podobami** (23. 11. 2026). Poznejši objavi [#288](https://github.com/igorkalsek/stk-website/pull/288) in [#289](https://github.com/igorkalsek/stk-website/pull/289) sta razširili samodejne povezave in katalog na **90 krajev**; nadaljnji spremembi [#291](https://github.com/igorkalsek/stk-website/pull/291) in [#296](https://github.com/igorkalsek/stk-website/pull/296) sta izboljšali postavitev fotografij na profilih. **Aktualni zaključni zapis** je v [poročilu DEV-061 o pokritosti](DEV-061_PLACE_PHOTO_COVERAGE_2026-11-23.md). Spodaj navedeni zgodovinski izostanek slike za Kranj `2026!320` je bil s #288 že odpravljen.

## Zgodovinska produkcijska evidenca prve izdaje — 23. 11. 2026

**PUBLISHED / PRODUCTION_VERIFIED** za tedanji objavljeni fazi #284 in #286. Zapis `IN_PROGRESS` se je nanašal na takrat odprta nadaljnja dela; za stanje po #288, #289, #291 in #296 glej zgornjo povezavo.

- **[PR #284](https://github.com/igorkalsek/stk-website/pull/284):** po lastnikovi ločeni odobritvi združen in objavljen v `main` (`a30817a` po tej izdaji). Katalog vsebuje 84 izbranih krajev in 168 lokalno optimiziranih WebP (84 profilov 960 × 540 in 84 miniatur 320 × 180). Ob izdaji je bilo natančno povezanih 171 izdaj oziroma 342 profilov SL/EN. Izvorne fotografije in prejšnje različice ostajajo ohranjene. Javne posamezne podobe nimajo ponavljajočega se napisa AI; kratko skupno obvestilo vodi v privzeto zložen razdelek »Viri in nastanek podob«.
- **[PR #286](https://github.com/igorkalsek/stk-website/pull/286):** lastnik je po uspešnih testih in zaključnem `@codex review` brez pomembnih ugotovitev odobril objavo. Združitev v `main`: [`accded1cb749079e86c7d8ff40e3888ef539308f`](https://github.com/igorkalsek/stk-website/commit/accded1cb749079e86c7d8ff40e3888ef539308f). Dodana je potrjena vezava **Kranj Q1021 ↔ Master 2026!317, 29. 11. 2026** ter ponovna uporaba obstoječih WebP 320 × 180 v Iskalniku in razrešenem Načrtu. Druga izdaja 2026!320 je bila **ob tej prvi objavi** še brez samodejne slike zaradi strogega ujemanja identitete; #288 je to pozneje odpravil.
- **Produkcijski pregled (23. 11. 2026):** [naslovnica](https://tekaski-koledar.si/) pravilno nalaga Kranj mini; [profil Kranj](https://tekaski-koledar.si/tek/2026/r000317-zimska-tekaska-runda-kanjon-kokre/) pravilno nalaga 960 × 540; [Iskalnik SL](https://tekaski-koledar.si/iskalnik-tekov/?q=Kanjon+Kokre) in [EN](https://tekaski-koledar.si/en/find-races/?q=Kanjon+Kokre) nalagata mini šele blizu vidnega območja; [Načrt SL](https://tekaski-koledar.si/moji-teki/) in [EN](https://tekaski-koledar.si/en/my-races/) prikazujeta miniature preverjenih razrešenih nastopov. Nobene dodatne zahteve Workerju zaradi miniatur.
- **Testi #286:** 1.014 enotskih, 283 namenskih brskalniških, build 783 strani in `git diff --check` PASS. Laboratorijski mobilni LCP ni poslabšan. CLS Iskalnika je že na izhodišču nad 0,10 (SL 0,227 → 0,235; EN 0,339 → 0,339; največji prirast 0,0083); terenske meritve še niso na voljo. Načrt ostaja pri CLS 0,029.
- **Zadržki:** zaradi natančne geografske identitete Ptuj, Križe (Tržič), Markovci, Cerknica in Sevnica ostajajo brez samodejne povezave. Zasebna licenčna evidenca DEV-061 z dne 23. 11. 2026 ohranja odprte primere Radovljica, Solkan, Sv. Andrej, štiri nepotrjene datotečne zapise Commons in presojo pogojev BY-SA. Objava ni samodejna potrditev pravic. Master/API, GPX, lokacije, identitete tekov in Ahotu niso bili spremenjeni.
- **Povrnitev:** objavo #286 je mogoče povrniti z ločenim revertom enega squash commita `accded1`; katalog #284 ima svoj izdani commit. Nadaljnji posegi zahtevajo nov pregled znotraj DEV-061, ne nove DEV naloge.

## Zgodovinski predogled in priprava izdaje (22.–23. 11. 2026)

*Naslednji odstavki o statusih `PENDING_RELEASE_REVIEW`, Draft in prihodnji združitvi so izvorni predobjavni QA-zapis, ohranjen zaradi sledljivosti. Aktualni status je naveden zgoraj.*

Stanje izbora je `OWNER_APPROVED_SELECTION`. Stanje pred izdajo je bilo `PENDING_RELEASE_REVIEW`.

- Uvoz je preveril 146 kontrolnih vsot SHA-256 in 146 WebP mer. Uvoženi profili so 960 × 540, miniature pa 320 × 180. Največja uvožena datoteka profila ima 200.976 B, največja miniatura 22.524 B. Celoten katalog ima 168 datotek WebP.
- Kranj V2, Trboje V3 in Mače pri Preddvoru V3 zamenjajo prejšnje datoteke. Drugih 11 parov datotek ohrani iste bajte. Od novih so Hotavlje, Slivnica (Cerknica), Šmarje pri Jelšah in Grosuplje v različici V2.
- Vir identitet je javni STK Worker za [2026](https://stk-master-api.igor-kalsek.workers.dev/?year=2026) in [2027](https://stk-master-api.igor-kalsek.workers.dev/?year=2027). Vsak zapis v manifestu povezav je natančen posnetek leta, vrstice, datuma, izvirnega naziva, kraja in regije. ID izvira iz DEV-056, kjer je na voljo, oziroma iz [Wikidata](https://www.wikidata.org/) kot identifikator samostojnega kraja. Potrjene različice zapisov kraja so vezane na konkretne izdaje.
- Pregled obsega vseh 73 uvoženih profilnih izrezov 16 : 9 in prav toliko sestav kartice 4 : 3. Posebej pregledani so Velenje, Stari trg pri Ložu, Ribčev Laz, Križe, Bovec, Piran, Postojna, Tržič in Cerknica. Pri Križah je končni izrez obstoječega potrjenega AI-izvirnika 1448 × 1086 pomaknjen nižje. Okno 1440 × 810 se začne pri x = 4 in y = 248. Obe izpeljanki iz istega okna ohranita zvonik in več spodnjega dela cerkve. Kartica 4 : 3 še vedno odreže del desnega roba. Profil 960 × 540 ima 119.290 B, miniatura 320 × 180 pa 10.114 B. V miniaturi Šentjurja je zvonik na robu, trg pa ostane razpoznaven. Širši pogled na okolico pri Mačah je del izbrane V3. Primerjave z zasebnimi izvirniki so predmet ločenega uredniškega pregleda.
- Na profilu je upodobitev pod prijavnimi podatki in osebnimi orodji. Skupno razkritje je na profilu za prijavnimi podatki in pred osebnimi orodji, na naslovnici pa pred karticami s sličicami. Obe mesti vodita v privzeto zložen razdelek »Viri in nastanek podob« na strani O projektu in zasebnost. Razdelek vsebuje 23 javnih navedb CC BY/BY-SA za izvorne fotografije.
- Zasebna evidenca licenčne triaže DEV-061 z dne 23. 11. 2026 hrani izvorne povezave, štiri odprte zapise Wikimedia Commons in tri ciljne primere za lastnikovo odločitev. Odprta je tudi presoja pogojev BY-SA za morebitne predelave. Vseh 84 potrjenih podob ostaja v #284. Za enotno izdajo je potrebna ločena odobritev lastnika.
- Povrnitev celotnega predogleda je mogoča z `git revert` commitov razširitve na veji #284, od novejšega proti starejšemu. Za umik posamezne nove podobe zadošča odstranitev njenih povezav DEV-061. Tri prejšnje izpeljanke so v zgodovini veje.

## Pregled povezav

V izgradnji je 171 različnih izdaj z upodobitvijo oziroma 342 profilov SL/EN. Od tega je 113 novih izrecnih povezav, 19 predhodnih izrecnih povezav in 39 obstoječih povezav DEV-056. `Leto!vrstica` se nanaša na vrstico javnega pogleda Master.

| Kraj | ID | Status | Izdaje / razlog |
| --- | --- | --- | --- |
| Kranj | Q1021 | PASS | 2026!261, 2026!313, 2026!315, 2027!61, 2027!64, 2027!66 |
| Celje | Q1012 | PASS | 2027!6, 2027!10, 2027!14, 2027!32 |
| Štanjel | Q392333 | PASS | 2026!266 |
| Zagorje ob Savi | Q15930 | PASS | 2027!48 |
| Žalec | Q631387 | PASS | 2026!307, 2026!309, 2026!310, 2027!51, 2027!52, 2027!53, 2027!54, 2027!55, 2027!56 |
| Ljubljana | Q437 | PASS | 2026!262, 2026!270, 2027!9, 2027!28, 2027!29, 2027!46, 2027!47 |
| Maribor | Q1010 | PASS | 2027!15, 2027!16, 2027!38 |
| Brdo pri Kranju | Q903426 | PASS | 2026!269, 2027!62, 2027!67 |
| Ormož | Q1944509 | PASS | 2027!23, 2027!24 |
| Mače pri Preddvoru | Q4779331 | PASS | 2026!311, 2026!314, 2027!63 |
| Krvavec | Q1378440 | PASS | 2026!4, 2026!23, 2026!95, 2026!312, 2027!60, 2027!65 |
| Trboje | Q3500293 | PASS | 2026!316, 2026!319, 2027!74 |
| Trbovlje | Q8011202 | PASS | 2026!7, 2026!151, 2026!190, 2026!223, 2026!263, 2027!2 |
| Tacen (Ljubljana) | Q12803854 | PASS | 2026!230, 2026!231, 2027!71, 2027!72 |
| Izlake | Q1753813 | PASS | 2026!264 |
| Snovik | Q7548123 | PASS | 2026!265 |
| Velenje | Q15928 | PASS | 2026!267 |
| Nova Gorica | Q1018 | PASS | 2026!268 |
| Šmarjeta | Q2113343 | PASS | 2026!271 |
| Ravne na Koroškem | Q15911 | PASS | 2026!111, 2026!274 |
| Stari trg pri Ložu | Q3437450 | PASS | 2026!275 |
| Brezovica pri Ljubljani | Q2127005 | PASS | 2026!305 |
| Izola | Q15877 | PASS | 2026!255, 2027!7 |
| Radenci | Q3434276 | PASS | 2026!92, 2027!11 |
| Koper | Q1015 | PASS | 2026!50, 2026!63, 2027!57 |
| Bohinj (Ribčev Laz) | Q2689294 | PASS | 2026!142, 2027!13 |
| Portorož | Q564988 | PASS | 2026!237, 2027!58 |
| Kranjska Gora | Q2139428 | PASS | 2026!182, 2026!217, 2027!69 |
| Tolmin | Q8011223 | PASS | 2026!166, 2027!68 |
| Idrija | Q15875 | PASS | 2026!131, 2026!218, 2027!33 |
| Hrastnik | Q15871 | PASS | 2026!39, 2026!68, 2027!18 |
| Novo mesto | Q5266 | PASS | 2026!56, 2026!136, 2026!260 |
| Bled | Q202852 | PASS | 2026!30, 2026!90 |
| Ptuj | Q15906 | REVIEW | 2026!141 je neuraden in skrit v javnem koledarju. |
| Kočevje | Q12958961 | PASS | 2027!17 |
| Sežana | Q15916 | PASS | 2026!48, 2027!22 |
| Podbrdo | Q1090849 | PASS | 2026!156, 2026!161, 2026!198, 2027!21 |
| Črna na Koroškem | Q2573748 | PASS | 2026!178, 2026!183, 2027!20 |
| Medvode | Q2094435 | PASS | 2026!134, 2026!228, 2027!39 |
| Mojstrana | Q2201568 | PASS | 2026!187, 2027!42 |
| Rogla | Q23925175 | PASS | 2026!192, 2027!41 |
| Kamniška Bistrica | Q12793311 | PASS | 2026!188, 2027!30 |
| Podčetrtek | Q2265297 | PASS | 2026!199, 2027!59 |
| Šmarješke Toplice | Q323375 | PASS | 2026!146, 2027!49 |
| Ribnica | Q2596325 | PASS | 2026!201, 2027!40, 2027!76 |
| Velika planina | Q19709766 | PASS | 2026!196, 2027!31 |
| Spodnja Idrija | Q3023218 | PASS | 2026!179, 2027!25 |
| Hotavlje | Q3437943 | PASS | 2026!94, 2027!27 |
| Križe (Tržič) | Q2198804 | REVIEW | Razpis navaja Tržič in Zavetišče v Gozdu. Tehnični izrez podobe je popravljen. |
| Gače | Q4881790 | PASS | 2026!170, 2027!50 |
| Markovci | Q8009642 | REVIEW | Razpisi umeščajo Markoton v Bukovce. V katalogu sta Markovci in Bukovci ločeni naselji. |
| Slivnica (Cerknica) | Q6290738 | PASS | 2026!31, 2027!34 |
| Kamnik | Q15883 | PASS | 2026!67, 2026!69, 2026!289 |
| Škofja Loka | Q15922 | PASS | 2026!158 |
| Ajdovščina | Q15854 | PASS | 2026!72, 2026!202 |
| Bovec | Q15855 | PASS | 2026!200 |
| Litija | Q2115226 | PASS | 2026!144 |
| Piran | Q1382 | PASS | 2026!77 |
| Postojna | Q15901 | PASS | 2026!189 |
| Radovljica | Q604194 | PASS | 2026!135, 2026!164 |
| Slovenj Gradec | Q15918 | PASS | 2026!243 |
| Tržič | Q2638131 | PASS | 2026!60 |
| Metlika | Q15896 | PASS | 2026!114 |
| Rogaška Slatina | Q3502521 | PASS | 2026!132 |
| Cerknica | Q15860 | REVIEW | 2026!155 je ob Cerkniškem jezeru. Fotografija kaže naselje Cerknica. |
| Šentjur | Q15921 | PASS | 2026!104, 2026!293 |
| Slovenska Bistrica | Q15917 | PASS | 2026!64 |
| Jesenice | Q4165497 | PASS | 2026!45 |
| Radlje ob Dravi | Q6565933 | PASS | 2026!82, 2026!220 |
| Mirna Peč | Q3444661 | PASS | 2026!37, 2026!160 |
| Sevnica | Q15915 | REVIEW | Razpis za 2026!84 navaja štart v samostojnem naselju Orehovo. |
| Slovenske Konjice | Q15919 | PASS | 2026!232 |
| Svečina | Q1883356 | PASS | 2026!116, 2026!253 |
| Hotedršica | Q1964524 | PASS | 2026!105, 2026!210 |
| Solkan | Q543631 | PASS | 2026!22, 2026!256 |
| Šentvid pri Stični | Q2613333 | PASS | 2026!219 |
| Šmarje pri Jelšah | Q4489175 | PASS | 2026!149 |
| Vojnik | Q16469 | PASS | 2026!221 |
| Železniki | Q3440936 | PASS | 2026!113 |
| Grosuplje | Q15870 | PASS | 2026!290, 2026!299 |
| Zgornje Jezersko | Q2797858 | PASS | 2026!284 |
| Sečovlje | Q565188 | PASS | 2026!294 |
| Sv. Andrej | Q2842447 | PASS | 2027!44 |
| Moravče | Q644115 | PASS | 2026!258 |

### Druge zadržane povezave

- Go4Trail `2026!256` ima v Masterju navedeno Novo Gorico. Razpis navaja kajak center Solkan, zato je povezan s Solkanom. [Go4Trail](https://go4trail.si/sl)
- Kamnik `2026!58` in `2026!79` ostajata brez slike mesta zaradi ločenih naselij Stahovica in Mekinje. [Tek k Sv. Primožu](https://kgtpapez.si/images/razpis_tek_na_sveti_primo_2026_OK.pdf) · [Mekinjski kros](https://mekinje.info/mekinjski-kros/)
- Portorož `2026!25` ostaja brez mestne panorame, ker je cilj na polotoku Seča. Velenje `2026!308` ostaja brez panorame drugega jezera oziroma naselja ob njem. [Kamp Lucija na Seči](https://www.portoroz.si/sl/kje-ostati/kampi-in-glamping/obj/13246-kamp-lucija)
- Kamnik `2026!59` in `2026!125–127` imata gorsko oziroma večkrajevno prizorišče. Neposredni izvedbi Trail Velika Planina sta povezani s planino.
- Novo mesto `2026!203` ostaja brez slike. Organizator tek umešča v Stopiče. [ŠD Stopiče](https://stopicetrailtek.webflow.io/)
- Bohinj `2026!41` ostaja brez samodejne slike Ribčevega Laza. Izdaji Teka štirih srčnih mož imata izrecno potrjen kraj. [Razpis 2026](https://www.tek4src.si/razpis-tek-stirih-srcnih-moz/) · [Razpis 2027](https://www.tek4src.si/razpis-tek-stirih-srcnih-moz-27/)
- Otočec–Šmarjeta `2026!295`, Trbovlje–Hrastnik `2027!4` in Bukovci (Markovci) `2027!43` nimajo samodejne upodobitve bližnjega ali enega izmed naštetih krajev. Za Kriško goro ostajata zadržani izdaji `2026!106` in `2027!35`. [Razpis Kriška gora 2026](https://protime.si/wp-content/uploads/2025/11/5.-Kriska-gora-trail-razpis_V2.pdf) · [Razpis 2027](https://protime.si/dogodek/6-kriska-gora-trail-2027/) · [Markoton 2026](https://www.markovci.si/dogodek/1220835)

## Priprava enotne izdaje

- Preizkusno združeno drevo aktualnega `main` (`564ddd1`) in glave #284 vsebuje zaporedje #280 → #281 → #284. `git merge-tree` je ustvaril drevo brez konfliktov. Pregled razlik proti `main` vključuje vse tri plasti DEV-061 in tri obstoječe fotografske datoteke iz prejšnjega osnutka. Popravek izreza spreminja samo dva WebP-ja kraja Križe, dokumentacijo in regresijski test.
- Po ločeni odobritvi lastnika osvežiti `main`, ponoviti preizkus združljivosti in vključiti `main` na vejo #284. Nato preusmeriti osnovo obstoječega osnutka #284 na `main` in na tej osnovi ponoviti pregled celotnega diff-a, CI ter predogled. Osnutka #280 in #281 lahko ostaneta odprta do zaključka tega pregleda.
- Po odobritvi izdaje uporabiti en združitveni commit prek končnega PR-ja #284, da je povrnitev celotne izdaje mogoča z enim revertom tega commita. Preveriti produkcijski Cloudflare build in po objavi preizkusiti SL/EN, izrez, oznake, ustrezne povezave in primere brez slike. Nato uskladiti status #280 in #281 kot nadomeščenih osnutkov brez samostojne izdaje.
