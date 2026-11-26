# DEV-059 · Primerjava profilov tekov

V vsakem paru je na levi posnetek aktualnega `main` (`e8856bb`), na desni pa sprememba iz tega PR-ja. Oba lokalna builda sta uporabila iste odgovore javnega STK Workerja in isti datum prikaza, 26. 11. 2026. Posnetki v Chromiumu zajemajo profil od glave do konca pomožnih orodij. Zunanji brskalniški klici so bili pri zajemu blokirani, zato oznake, ki se naložijo ob obisku, na posnetkih lahko manjkajo.

| Profil | SL · 390 px | SL · 1440 px | EN |
| --- | --- | --- | --- |
| Tek z Burjo 2027 | [Prej/potem](burja-sl-390.webp) | [Prej/potem](burja-sl-1440.webp) | |
| 9. Parenzana Marathon | [Prej/potem](parenzana-sl-390.webp) | [Prej/potem](parenzana-sl-1440.webp) | |
| Najnaj21 2027 | [Prej/potem](najnaj21-sl-390.webp) | [Prej/potem](najnaj21-sl-1440.webp) | |
| 8. Trail Celje | [Prej/potem](celje-sl-390.webp) | [Prej/potem](celje-sl-1440.webp) | |
| K24 Ultra Trail | [Prej/potem](k24-sl-390.webp) | [Prej/potem](k24-sl-1440.webp) | [390 px](k24-en-390.webp) · [1440 px](k24-en-1440.webp) |

[Odprte podrobnosti prijavnine za Tek z Burjo](burja-sl-390-potem-odprto.jpg) pokažejo nespremenjeni opis, vključno s pojasnilom o manjkajočem zanesljivem razponu.

## Informacijska preglednost

- **Tek z Burjo** — Kratek prikaz prijavnine skrajša pot do opomb o sobotnem in nedeljskem programu. Iz glave vodi bližnjica do izvornih opomb.
- **Parenzana** — Razpon 21–95 € ostane ob prijavnih podatkih, celoten cenik pa se odpre s podrobnostmi. Lokacije in okvirne ure štartov so v ločenih odstavkih in dostopne iz glave.
- **Najnaj21** — Osnovna prijavnina in rok sta v prijavnem razdelku. Trasa in vzpon sta skupaj. Družinska ponudba z uro otroškega teka ima eno mesto.
- **Trail Celje** — Povezava na trase je v svojem razdelku. Opomba s programom in prijavo na prizorišču je vidna nad orodji. Do izvornega programa vodi bližnjica iz glave.
- **K24** — Štirje strukturirani štarti ostanejo v glavi. Pod prijavnimi podatki so uradna trasa, dva GPX z nepotrjenima letnicama in vzpon z oznako, da razdalja ni navedena. Podvojeni poudarek 100 km je odstranjen.

Na mobilnem K24 se je glavni stolpec skrajšal s 1794 na 1440 px. Pri mobilni Parenzani so razmaknjeni odstavki dodali 23 px v glavnem stolpcu, pomožna orodja pa so se skrajšala za 230 px. Pri Najnaj21 na namizju je glavni stolpec zaradi zaporedne postavitve višji za 37 px, družinska ponudba pa pride na vrsto pred shranjevanjem.

## Preverjanje

- `npm test` je opravil 1031 testov. `npm run build` je preveril 772 profilov SL/EN.
- Nabor `npm run test:browser:race-profiles` je opravil 128 testov. Šest novih preizkusov je preverilo vseh pet profilov ter Nočni tek Medvode, Velenje Trail in arhiv Lahinja Trail v SL/EN pri 390, 768 in 1440 px.
- Dodatnih 69 preizkusov je pokrilo GPX, prijavnine, roke, deljenje in jezik izvornih opomb. Pri zajemu se ujemajo povezave in analitični atributi kontrol, vključno s koledarskimi izvozi ob upoštevanju časa izdelave datoteke iCal.
- `git diff --check` je uspešen.

## Kandidati za ločen uredniški pregled

| Profil | Kaj preveriti v uradnem viru pred popravkom |
| --- | --- |
| Tek z Burjo 2027 | Tarifna obdobja in morebitni zanesljivi razpon po kategorijah. Potrditi celoten večdnevni program in pogoje za Family Hike & Trail. |
| 9. Parenzana Marathon | Nenavadno ceno 31 € za 16 km v opisu. Okvirne ure drugih tras ohraniti kot opombo, dokler organizator objavlja odvisnost od prihoda vodilnega tekača. |
| Najnaj21 2027 | Letnico poznejših prijavnih obdobij. V družinskem opisu ločiti otroški program od podatkov o glavnem teku. |
| 8. Trail Celje | Potrditi razdaljo modre trase za to izvedbo. Javni profil je ob začetnem pregledu kazal 14 km, poznejši odgovor Workerja 15 km. Za strukturirani prikaz mora biti preverjena vrstica `Štarti:` zadnja, po opombi o prijavah na prizorišču. |
| K24 Ultra Trail | Preveriti, kateri disciplini pripada 5.420 m+ in iz katerih izvedb sta GPX za 50 in 10 km. Trenutni javni podatki teh povezav ne dokazujejo. |
