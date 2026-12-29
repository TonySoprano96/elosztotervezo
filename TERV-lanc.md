# Terv: alaprajztól a teljes tervdokumentációig, egy láncban

Szilveszter megbízása, 2026-12-28. Ág: `ralph/teljes-lanc` (kiindulás: v54, 5d6bfe6). Csak ezt a tervet kövesd; a `TERV.md` 14–20. feladata háttér.

Cél: megrajzolom az alaprajzot (kiállások, csövezés, vezetékezés), ebből a program elkészíti az elosztó tervét, majd a teljes tervdokumentációt pontos mennyiségekkel. Mindez a vállalatirányítási appban, a projekthez mentve.
Teszt: `for f in tests/*.test.js; do node "$f" || exit 1; done` (élesítés előtt egyszer, a GitHub futtatja; lásd CLAUDE.md, „Kevés teszt”)
Gyors teszt: `node tests/core.test.js` és `node tests/home.test.js` (párhuzamosan), képernyőteszt név szerint: `node tests/home-screen.test.js <névrészlet>`

## Ami már megvan, ne írd újra

- Körök, csövezés, vezetékezés: `ET.autoHome`, `ET.circuitGroups`
- FI-elosztás és szekrény: `ET.fiPlan`, `ET.buildCabinet`
- Cső- és vezetékhossz: `ET.homeMeasure`, `ET.homeBom`
- Anyagjegyzék: `ET.bom`. Kötés: `ET.connect`, `ET.wiringList`. Egyvonalas rajz: `ET.oneLine`. Dokumentáció: `docView` (`js/app.js`)
- Átadás az árajánlatba: `tervezo/ajanlatba.py` a vállalatirányítási appban

## Szilveszter döntései (2026-12-28)

- A szekrényt ÉS a belső bekötést is a program készíti el, javaslatként. Átnézem, egy gombbal elfogadom, egy lépésben visszavonható, utána mindent átírhatok. Ez felülírja a korábbi „vezetéket nem köt” szabályt, de csak ennél a javaslatnál.
- Ha az alaprajz később változik, a program megmutatja, mi változna az elosztóban (új, törölt, módosult), és csak az elfogadásom után írja át. Amit kézzel módosítottam vagy kötöttem be, ahhoz nem nyúl; ütközésnél szól.
- „A 3D és a 2D tervező és az elosztószekrény tervező 2 külön ágon fusson a vállalatirányítási appba. Ne azon belül, hanem 2 külön ágon, és össze legyenek kötve a tervdokumentációhoz.” Értelmezésünk (nem git-ág): a vállalatirányítási appban két külön rész, külön menüponttal és belépéssel: (A) alaprajz és nyomvonal, 2D és 3D; (B) elosztószekrény. Mindkettő ugyanannak a projektnek ugyanazt a tervét nyitja, és közös a tervdokumentáció. Közös adat, nincs másolat a kettő között.

- „A legelső mindig a feszültséglevezetés. Utána jön a többi készülék.” (2026-12-28) Tehát a szekrényben és a bekötésben is: betáp → kapcsok → túlfeszültség-levezető → főkapcsoló (ha van) → FI-k → kismegszakítók. A főkapcsoló helyét ezért nem kell kérdezni.
- „A két túlfeszültség-levezetőt egymással automatikusan összeköti, attól függetlenül az külön kör.” (2026-12-29) Tehát a program csak egy levezetőt köt be, a másikhoz nem nyúl, és kiírja, hogy a betápját kézzel kell megadni; egy húzás sem köt össze kettőt.

## Kérdések, amelyeket a program tesz fel

1. A szekrényen belüli vezetékek keresztmetszete
2. Hány kör lehet egy FI alatt (most 6), és mi menjen külön FI-re
3. Főkapcsoló mindig kerüljön-e be (hány amperes; a helye a levezető után, ezt nem kérdezi)
4. Milyen szerelvénydobozt és keretet számoljon a dugaljakhoz
5. Dobozonként és a szekrénynél mennyi vezetékráhagyás legyen (a 20% mellett)

Szilveszter válasza (2026-12-28): „Szakmai kérdések, azok mind legyenek opcionálisak. Kérdezze meg mindre a kérdést, mielőtt elkészíteném automatikusan az elosztót.” Tehát:
- Nincs beégetett érték. A program az elosztó elkészítése előtt mind az ötöt megkérdezi, egyik sem kötelező, bármelyik kihagyható.
- Kihagyott válasznál nem talál ki értéket, és nem áll meg: ami a válasz nélkül is elkészül, az elkészül, a hiány jelezve van az átnézőlapon, a kötési listán és a dokumentációban („keresztmetszet nincs megadva”).
- Ha a 2. kérdésre nincs válasz, új FI nem készül, a beosztatlan kör bekötetlen marad és hiányként látszik; FI nélkül magától soha nem köt be kört.
- A megadott válaszokat megjegyzi, legközelebb kitöltve jönnek, átírhatók.

### Villás sín (Szilveszter, 2026-12-28)

- „Minden kis megszakító sinnel megy.” Ha egy FI körei nem férnek egy sorba, egyfázisúnál 1 vezeték viszi le a fázist a következő sorba, onnan megint sín.
- Három fázisnál 3 vezeték megy le, az előző sor kismegszakítóiról vagy az FI-ről, onnan megint háromfázisú sín.
- A még bekötetlen körök fázisa a sín mintájához igazodhat.
- 2026-12-29 (kézzel jelölt képe alapján): a sín csak a kismegszakítók alatt fut, az FI alá nem megy be, a kimenő nullájához nem ér. Az FI L1, L2, L3 kapcsáról egy-egy vezeték megy az 1., 2., 3. kismegszakítóhoz (egy fázisnál egy vezeték az elsőhöz).

## Feladatok

- [x] 1. „Elosztó elkészítése” gomb a lakás vezetékezése után. Egy átnézőlapon mutatja a köröket, kismegszakítókat, FI-ket, a levezetőt és a szekrény méretét. Ha egy kiállásnak nincs köre, vagy nem ér el az elosztóig, megmondja, melyik az, és odaugrik.
  - Kész, ha: a berendezett 4 szobás háznál az `ET.autoHome` után a gomb látszik, az átnézőlap számai egyeznek az elfogadás utáni szekrénnyel, az elfogadás egy lépésben visszavonható; kör nélküli és el nem ért kiállásnál a lap névvel felsorolja, és koppintásra a rajzon odaugrik
- [x] 2. Belső bekötés javaslata: betáp, kapcsok, főkapcsoló és levezető (ha van), FI-k, kismegszakítók, N- és PE-sínek. Egy- és háromfázisú betápnál, PEN és N + PE módban is. Külön, képernyő nélkül tesztelhető függvény legyen, és az `ET.connect` szabályain menjen át. Előtte a „Kérdések” szakasz öt kérdése, mind kihagyható.
  - Kész, ha: a kérdések az átnézőlapon az elfogadás előtt megválaszolhatók és kihagyhatók; ha minden kör FI-je eldőlt, elfogadás után az egyvonalas rajzon nincs bekötetlen készülék, és a kötési lista teljes
- [x] 3. Változáskövetés az alaprajz és az elosztó között a fenti döntés szerint. Minden körnél látszik, melyik kismegszakító és melyik kiállások tartoznak össze, mindkét irányból koppintva.
  - Kész, ha: elfogadott elosztó után új, törölt és módosult kiállásnál a lap mindhármat külön sorolja, elfogadásig a szekrény nem változik; kézzel átírt vagy bekötött készülék érintetlen marad, és az ütközés látszik
- [x] 4. Teljes anyagjegyzék: a mostani tételek mellé a dugalj, kapcsoló, lámpahely, gépkiállás, kötődoboz és szerelvénydoboz, darabszámmal. Vezeték keresztmetszet és szín/szerep szerint (fázis, nulla, föld, kapcsolt, váltószál). Semmi nem számolódhat kétszer.
  - Kész, ha: a darabszámok egyeznek az alaprajzzal, a szerep szerinti hosszak összege az `ET.homeMeasure` hosszával
- [x] 5. Teljes tervdokumentáció egy nyomtatható PDF-ben:
  1. fedlap: cég, ügyfél, cím, dátum
  2. alaprajz a kiállásokkal és körszámokkal
  3. nyomvonalrajz csőméretekkel és jelmagyarázattal
  4. körök táblázata: kismegszakító, FI, fázis, keresztmetszet, hossz, feszültségesés
  5. egyvonalas rajz
  6. szekrényrajz
  7. kötési lista
  8. anyagjegyzék: cső, vezeték, készülékek, szerelvények
  9. ellenőrzés és nyitott hiányok
  - Minden rész ki-be kapcsolható. A4-en és fekete-fehérben is olvasható. Lakás nélküli tervnél a mostani dokumentáció marad.
- [x] 6. Vállalatirányítási app: új változat átvétele a `tervezo_atvetel` paranccsal, külön ágon. A projekt oldaláról megnyílik a terv és a dokumentáció, az ügyfél és a cím magától bekerül. Az új tételek átmennek az árajánlatba, párosítással. Az ár bruttó és alanyi adómentes. Párosítás vagy ár nélküli tételt jelezzen, árat ne találjon ki.
  - Két külön rész a fenti döntés szerint: alaprajz és nyomvonal, illetve elosztószekrény, külön belépéssel, közös projekttel és közös tervdokumentációval. A tervezőben ehhez indítási mód kell (melyik rész nyíljon meg), a mostani különálló használat változatlan.
- [x] 7. Végső próba a teljes láncon: alaprajz → elosztó → bekötés → dokumentáció → árajánlat. Egy- és háromfázisú házzal, iPad (1180×820) és telefon (390×844) méretben, térerő nélkül is.

## Ellenőrző példa

A beépített berendezett 4 szobás ház (`ET.HOUSES[0].full()`) legyen állandó teszt. A lánc végén:
- minden kiállásnak van köre, minden körnek pontosan egy kismegszakítója
- az anyagjegyzék kismegszakító- és FI-darabszáma egyezik a szekrénnyel
- a dugaljak, kapcsolók és dobozok száma egyezik az alaprajzzal
- a cső és a vezeték hossza egyezik az `ET.homeMeasure` eredményével
- nincs bekötetlen készülék

## Szabályok

- Szakmai értéket ne találj ki. Ha hiányzik, kérdezz, és addig a tőle nem függő feladattal haladj.
- A program javaslatot ad, a szakmai ellenőrzés Szilveszteré. Ez a dokumentációban is szerepeljen.
- Bővíts, ne írj újra. A régi tervek nyíljanak meg, a meglévő tesztek maradjanak zöldek, tesztet ne gyengíts.
- A main ágra ne ments, és ne élesíts az engedélye nélkül. A végén próbaverziót kér.
- Szilveszterrel magyarul, röviden beszélj.
- Az első indítás legfeljebb 3 kör.
