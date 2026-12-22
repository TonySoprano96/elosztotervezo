# Terv

Cél: az elosztószekrényben minden készülék rákattintással szerkeszthető, ujjal mozgatható, és a felhasználó maga köti össze, hogy mi honnan kap betápot, pontos és tesztelt számításokkal.
Teszt: `for f in tests/*.test.js; do node "$f" || exit 1; done`

## Alapelvek

- 2D-s rajz marad, 3D nincs.
- Elsősorban telefonon használják: minden művelet menjen érintéssel is.
- Nincs külső függőség és fordítási lépés. A számítás a `js/core.js`-ben van, a képernyő a `js/app.js`-ben.
- A korábban mentett terveknek és fájloknak továbbra is meg kell nyílniuk.
- Minden módosítás visszavonható.
- Szabványértéket, táblázatot, határértéket csak a felhasználó jóváhagyásával szabad beírni vagy átírni.

## Ami már megvan (nem kell újraírni)

- Szerkesztő ablak a készülék és a kör adataival (most a ceruza gombbal nyílik)
- Mozgatás gombokkal, gépen egérrel
- FI kiválasztása a kör adatainál, listából
- Ellenőrzések, anyagjegyzék, nyomtatás, visszavonás

## Feladatok

- [x] 1. Mozgatás, törlés és másolás átemelése a `js/core.js`-be, tesztekkel
  - Kész, ha: a mostani 12 teszt mellett 1000 véletlenszerű mozgatás, másolás és törlés után sem vész el vagy duplázódik készülék, nincs azonos azonosító, és egy művelet sem tölt túl egy sort
- [x] 2. Kapcsolatok az adatmodellben: minden készüléknek legyen „honnan kap betápot” adata (egy másik készülék, a főbetáp, vagy nincs bekötve)
  - Kész, ha: egy kör FI-je a kapcsolatokon felfelé haladva található meg, közbeiktatott készüléken át is; önmagába visszatérő kötés nem hozható létre; az FI-ellenőrzések és a terhelésszámítás ezt használják
- [x] 3. Régi tervek átalakítása az új kapcsolatokra
  - Kész, ha: mindkét sablonnál és egy régi formátumú fájlnál minden kör ugyanahhoz az FI-hez tartozik, mint az átalakítás előtt, és a kétszeri megnyitás sem változtat rajta
- [x] 4. Mozgatáskor és törléskor ne változzon meg észrevétlenül a bekötés (hiba: most másik sorba téve a kör az ottani FI alá kerül, törölt FI-nél pedig érvénytelen hivatkozás marad)
  - Kész, ha: a kör áthelyezés után is az eredeti FI-hez tartozik; FI törlésekor a körei „nincs bekötve” állapotba kerülnek, és az ellenőrzés mindegyiket jelzi; visszavonásra a kötések is visszaállnak
- [x] 5. Koppintásra azonnal nyíljon meg a szerkesztő ablak
  - Kész, ha: a rajzon bármelyik készülékre egyszer koppintva megnyílik az ablak, az átírt adat rögtön látszik a rajzon, és az ablakból a másolás, a törlés és a gombos mozgatás is elérhető
- [x] 6. Minden készülékhez saját felirat, gyártó, típus/cikkszám és megjegyzés
  - Kész, ha: ezek mentés és újranyitás után is megvannak, a felirat a rajzon, a gyártó és a cikkszám az anyagjegyzékben is megjelenik, és az eltérő gyártójú azonos készülékek külön sorba kerülnek
- [x] 7. Mozgatás ujjal: hosszan nyomva megfogható, húzva áttehető
  - Kész, ha: soron belül és sorok között is működik, látszik, hová kerül a készülék, tele sorba nem engedi, a rövid koppintás továbbra is a szerkesztőt nyitja, és az oldal görgetése megmarad
- [x] 8. Vezetékek kirajzolása a szekrényrajzon
  - Kész, ha: minden kapcsolat vonalként látszik, FI-nként külön színnel és számozással, mozgatás után követi a készüléket, ki-be kapcsolható, és a bekötetlen készülék jelölve van
- [x] 9. Kötés mód: koppintás a forrásra (például FI 1), majd sorban a körökre, amelyeket ellát
  - Kész, ha: így egy FI alá több kör egymás után beköthető, a kötés átköthető és bontható, a tiltott kötésnél magyar üzenet mondja meg az okot, és a szerkesztő ablakban is ugyanaz a kötés látszik
- [x] 9/b. Főelosztó kapocs: a szekrénybe tehető készülék, a betáp ide érkezik, és innen mennek a vezetékek az FI-relékhez
  - A felhasználó szabálya (2026-12-21): 1 fázisnál 3 különálló kapocs (fázis, nulla, PE), 3 fázisnál 5 (3 fázis, 1 nulla, 1 PE)
  - Egy kapocs kb. 1,3 modul széles, a program kapcsonként 2 modullal számol (1F: 6, 3F: 10 modul), átállíthatóan (felhasználó, 2026-12-21)
  - Az 1F sablonban ehhez nagyobb szekrény kell, hogy maradjon tartalékhely
  - Az új terv a betáp, kapocs, FI-relék sorrenddel indul; a főkapcsolót tervenként a felhasználó köti be (felhasználó, 2026-12-21)
  - Kész, ha: a kapcsok száma követi a betápot (1F: 3, 3F: 5), a rajzon külön kapcsokként látszanak, az FI-k innen köthetők, az új tervek és a sablonok e szerint indulnak, a korábban mentett tervek kötése nem változik, és az anyagjegyzékben is szerepel
- [x] 10. Kötési lista a nyomtatott dokumentációban
  - Kész, ha: a dokumentáció FI-nként felsorolja a hozzá tartozó köröket, külön a bekötetleneket, és egyezik a rajzzal
- [x] 11. Pontosság: a felhasználó által jóváhagyott, kézzel kiszámolt példák tesztként
  - Kész, ha: áram, feszültségesés, fázisterhelés, FI-terhelés és anyagösszesítő mindegyikére van legalább egy 1F-es és egy 3F-es jóváhagyott példa, és a program mindet adja
- [x] 12. Kiadás előtti végső ellenőrzés
  - Kész, ha: az összes teszt sikeres, a teljes folyamat (új terv, hozzáadás, szerkesztés, mozgatás, bekötés, mentés, újranyitás, nyomtatás) telefon méretű képernyőn hiba nélkül végigmegy, az `sw.js` VERSION értéke és a README frissült

### Kézi bekötés pontról pontra (a felhasználó jóváhagyta, 2026-12-22)

A felhasználó szabályai:
- Nincs automata kötés: a készülékek a helyükön vannak, a vezetékeket ő köti két csatlakozópont megnyomásával. Egy pontra több vezeték is mehet.
- Jelölés: L (3 fázisnál L1, L2, L3), N, PE; az N kék, a PE zöld. A „B” jel megszűnik.
- A betáp PEN-ként vagy szétválasztva, N + PE-ként érkezik; tervenként választható. PEN-nél a szétválasztást is ő köti be.
- Levezető: 3P+N felül L, L, L, föld, alul a 2. modulnál N; 1P+N felül L és föld, alul N.
- Az ő bekötése: a kapcsokról a levezető tetejére L és PE, az aljára N; a levezető tetejéről tovább az L az FI tetejére; az N is az FI tetejére; az FI aljáról a fázis a kismegszakító aljára, a kismegszakító felül adja tovább a kör felé.
- A kismegszakítónál csak a fázist kell bekötni, a körök N és PE vezetője nem kerül a rajzra.
- Bármelyik készülék bármelyik szabad modulhelyre tehető, az üres hely megmarad.

- [x] 13. Szabad elhelyezés: a készülékek bármelyik szabad modulhelyre tehetők, a köztük lévő üres hely megmarad
  - Adat: minden készüléknek kezdő modulhelye van; a régi terveknél ez a mostani, balra tömörített hely
  - Kész, ha: húzással (ujj, egér) és gombokkal is üres sor közepére és végére tehető a készülék, ott is marad mentés és újranyitás után; két készülék nem kerülhet egymásra; törlés után a többi nem csúszik el; a feliratcsík, a nyomtatás és a tartalék számítása az üres helyekkel is helyes
- [x] 14. Külön kapcsok és a betáp módja
  - Kész, ha: az L (3F: L1, L2, L3), N és PE kapocs külön, egyenként mozgatható készülék (2 modul, átállítható, a mostani kinézettel); a korábbi egybefüggő kapocs megnyitáskor külön kapcsokra bomlik; az Adatok lapon választható a PEN vagy az N + PE betáp; az anyagjegyzékben helyes a darabszám
- [x] 14/b. A készülékek szélessége a felhasználó táblázata szerint (2026-12-22), és a hiányzó készülékek
  - Milliméterben, zárójelben a modul (17,5 mm-rel, a legközelebbi egészre): kismegszakító 1P / 2P / 3P / 4P 18 / 36 / 54 / 72 (1 / 2 / 3 / 4); FI-kismegszakító 1P+N 36 (2), 3P+N 72 (4); FI 2P 36 (2), 4P 72 (4); levezető 1P+N 70 (4), 3P+N 140 (8); főkapcsoló 1P / 2P / 3P / 4P 18 / 36 / 54 / 72; impulzusrelé 18 (1); fázisjelző, jelzőlámpa 18 (1); mágneskapcsoló 2P 25 A 36 (2), 4P 25–63 A 72 (4); csengőtrafó 72 (4); kapcsolóóra 54 (3); DIN dugalj 54 (3); fogyasztásmérő 1F 18 (1), 3F 63 A 90 (5), 3F 125 A 105 (6); kézi átkapcsoló 4P 63 A 105 (6)
  - Sorkapcsok: főelosztó sorkapocs 4P 125 A 176 (10; Legrand, 16 csatlakozós); fővezeték leágazó sorkapocs pólusonként 36,5 (2; Tracon FLECU); N/PE sorkapocs-blokk 276 (16; Legrand, 33 csatlakozós)
  - A listában a csillag jelentésével nem kell foglalkozni (felhasználó). Az egyenkénti kapocs marad 2 modul (korábbi döntése)
  - Kész, ha: az új készülékek ezzel a szélességgel kerülnek a szekrénybe, a hiányzó készülékek hozzáadhatók, a szélesség készülékenként átállítható, a mentett tervek készülékei nem változnak meg, és a sablonok elférnek a szekrényükben
- [x] 15. Csatlakozópontok és vezetékek az adatmodellben
  - Kész, ha: minden készüléknek megvannak a felső és alsó pontjai a vezető nevével; két pont közé vezeték tehető és levehető; a fáziskötésekből a program kiszámolja, mi honnan kap betápot, és a terhelések, az ellenőrzések és a jóváhagyott számpéldák ebből ugyanazt adják; a régi tervek „honnan kap betápot” adata fázisvezetékké alakul, a számításuk nem változik; különböző vezetők (például L és N) összekötését érthető üzenettel elutasítja
- [x] 16. Pontok és vezetékek a rajzon
  - Kész, ha: a pontok a készülékek tetején és alján a helyükön látszanak, az L, N, PE vezetékek a megfelelő pontból indulnak és külön színűek, a levezető pontjai a szabály szerintiek, a betáp L, N, PE vagy L, PEN jelekkel érkezik
  - A felhasználó hibajelzése (2026-12-22): a kijelölt készülék kék kerete rálóg a szomszédra, és eltakarja a jelző pontját. Semmilyen keret, jel vagy pont ne lógjon át a szomszédos készülékre
- [x] 17. Kötés mód pontról pontra
  - Kész, ha: telefonon két pont megnyomása összeköti őket, a vezeték megnyomása után törölhető, van visszavonás, a pontok ujjal biztosan eltalálhatók; az új tervek, a sablonok és az új készülékek vezeték nélkül indulnak; a felhasználó fenti bekötése 1F és 3F tervben is végigköthető
- [x] 17/b. Villás elosztósín (a felhasználó kérése, 2026-12-22, a képe alapján)
  - Négyféle: 1P (L, L, L…), 2P (L1, L2 váltakozva), 3P (L1, L2, L3 váltakozva), 3P+N (N, L1, L2, L3 váltakozva); modulonként egy villa, darabolható; a képen lévő 2P-s: Schneider Easy9 R9XFH218, 18 modul, 320 mm, 63 A
  - Kész, ha: a négy sín hozzáadható a szekrényhez, egy sorban több készülék azonos oldali pontjait köti össze egyszerre, a hossza modulban állítható, a rajzon sínként látszik, törölhető, a számítás ugyanúgy kezeli, mint a vezetéket, és az anyagjegyzékben szerepel
- [x] 18. Ellenőrzés, kötési lista és nyomtatás az új kötéshez
  - Kész, ha: az Ellenőrzés lap jelzi, melyik pont nincs bekötve, a kötési lista pontonként írja le a vezetékeket, és a nyomtatott rajz ugyanezt mutatja
- [x] 19. Végső ellenőrzés
  - Kész, ha: az összes teszt sikeres, a teljes folyamat telefonon és táblagépen végigmegy, az `sw.js` VERSION értéke és a README frissült
- [ ] 20. Folyamatos kötés gomb nélkül (a felhasználó kérése, 2026-12-22: „a kötéseket egymás után tudjam csinálni, ne kelljen mindig rámenni a kötésre”)
  - Kész, ha: a Szekrény lapon külön mód bekapcsolása nélkül, a pontokra nyomva lehet kötni, pont–pont, pont–pont egymás után, köztes gomb nélkül; a készülék közepére nyomva továbbra is a szerkesztő nyílik, hosszan nyomva húzható
- [ ] 21. Nulla- és PE-gyűjtősín, bárhová tehető (a felhasználó kérése, 2026-12-22; a kinézethez képet küld)
  - Kész, ha: a kinézet a képe szerinti, a helye szabadon választható, a pontjaira köthetők az N és PE vezetékek, és az anyagjegyzékben szerepel


## Szakmai döntések a 11. feladat előtt

A felhasználó válaszol, addig ezek nem módosíthatók:

1. A kábelterhelhetőségi táblázat (`ET.IZ` a `js/data.js`-ben) most ezt tartalmazza, amperben, 2 / 3 terhelt érre:
   1,5 mm²: 16,5 / 15; 2,5 mm²: 23 / 20; 4 mm²: 30 / 27; 6 mm²: 38 / 34; 10 mm²: 52 / 46; 16 mm²: 69 / 62; 25 mm²: 90 / 80.
   Melyik szerelési módra érvényes? Hőszigetelt vagy gipszkarton falhoz kell-e külön, alacsonyabb értéksor?
2. Rendben van-e a feszültségesés határa: világítás 3 %, egyéb 5 %?
3. Rendben van-e a réz számításhoz használt fajlagos ellenállása: 0,0225 Ω·mm²/m?

Döntés (2026-12-21, felhasználó): egyelőre minden szakmai érték és szabály marad úgy, ahogy eddig volt. Ez vonatkozik a fenti három pontra, a bekötetlen kör beszámítására a főbiztosítónál (beleszámít) és a más köröket is tápláló kismegszakítóra vagy kombira (a továbbvitt terhelést nem ellenőrzi). Ez ideiglenes: a 11. feladat példáit továbbra is a felhasználónak kell jóváhagynia.

## Számpéldák a 11. feladathoz (a felhasználó jóváhagyta, 2026-12-21)

Kézzel, a programtól függetlenül kiszámolva, a jelenlegi szakmai értékekkel (230 / 400 V, cos φ = 1, réz 0,0225 Ω·mm²/m).

| Mit | 1F | 3F |
| --- | --- | --- |
| Áram | bojler 2,3 kW: 10 A | tűzhely 11 kW: 15,9 A |
| Feszültségesés | ugyanez, 20 m, 2,5 mm²: 1,6 % | ugyanez, 25 m, 4 mm²: 1,0 % |
| Fázisterhelés, egyidejűség 0,5 | bojler 2,3 kW + egyéb 4,6 kW: 15 A | tűzhely 11 kW (3F), bojler 2,3 kW (L1), egyéb 4,6 kW (L2): L1 12,9 A, L2 17,9 A, L3 7,9 A |
| FI-terhelés, egyidejűség 0,5 | csak a bojler van az FI alatt: 5 A | tűzhely és bojler az FI alatt: L1 12,9 A, L2 7,9 A, L3 7,9 A |
| Anyagösszesítő (kitalált árak, 27 % ÁFA) | 1 FI × 12 000 + 3 kismegszakító × 1 500 + 3 kör × 5 000 munkadíj: nettó 31 500, bruttó 40 005 Ft | 2 FI × 18 000 + 5 db 1P × 1 500 + 1 db 3P × 6 000 + 6 kör × 5 000 munkadíj: nettó 79 500, bruttó 100 965 Ft |

A felhasználó szabályai a jóváhagyáshoz (2026-12-21):

- Az egyidejűség csak a fázis- és az FI-terhelés becslésére való. A kábelt és a kismegszakítót a kör valós, teljes áramára kell méretezni, nem a csökkentettre.
- A réz fajlagos ellenállása 0,0225 Ω·mm²/m (üzemi hőmérsékletű réz) marad, mert a 20 °C-os 0,0175 kisebb esést adna; a 0,0225 a biztonságosabb.
