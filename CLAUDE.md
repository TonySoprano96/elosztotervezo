# Közös munkaszabályok: elosztótervező + vállalatirányítási app

Ugyanez a fájl van mindkét kódtárban. Ha az egyikben változik, a másikban is át kell írni. Szilveszterrel magyarul, röviden beszélj.

## Mi micsoda

| | Elosztótervező (T) | Vállalatirányítási app (V) |
| --- | --- | --- |
| Kódtár | TonySoprano96/elosztotervezo | TonySoprano96/vallalatiranyitas |
| Technika | HTML, CSS, JS; nincs külső könyvtár, fordítás, szerver | Python, Django; Railway |
| Feladata | alaprajz, csövezés, vezetékezés, elosztószekrény, dokumentáció | ügyfél, projekt, anyag, ár, árajánlat, számla |

- A tervezőt csak T-ben fejleszd. V ennek másolatát futtatja (`static/tervezo`), azt kézzel ne módosítsd. Átvétel V-ben: `python manage.py tervezo_atvetel <T mappája>`; a mostani változat: `tervezo/valtozat.json`.
- Kapcsolat: T-ben az `ET_HOST` (`js/app.js`), V-ben a `static/js/tervezo-kapcsolat.js` és a `tervezo` app. Az anyagjegyzék az árajánlatba a `tervezo/ajanlatba.py` úton megy.
- Honnan indulj: V-ben a `main` ágból. T-ben a legfrissebb ágból (`git branch -r --sort=-committerdate`), amelyben benne van a `ralph/teljes-lanc`; a `main` ott régi (v9). Mindig külön ágon dolgozz.
- A változat száma: T-ben az `sw.js` `VERSION`, V-ben a `tervezo/valtozat.json`.

## Mi van kész

- T: a teljes lánc: alaprajz 2D-ben és 3D-ben, kiállások, körök, automatikus csövezés és vezetékezés, elosztó elkészítése, belső bekötés javaslata, változáskövetés, teljes anyagjegyzék, teljes tervdokumentáció. A `TERV-lanc.md` mind a 7 feladata kész (2026-12-28).
- V: a tervek projekthez mentve, térerő nélküli munka, anyagpárosítás, átadás az árajánlatba.

## Mit kell csinálni

Nincs előre kiadott feladat: azt csináld, amit Szilveszter kér. Kész feladatot ne kezdj újra. Döntései a `TERV-lanc.md`-ben vannak, abban keress.

## Hogyan

- Szakmai értéket (keresztmetszet, magasság, mélység, határérték) és árat ne találj ki. Ha hiányzik, kérdezz, és a tőle nem függő feladattal haladj.
- A program javasol, Szilveszter fogadja el. Amit kézzel átírt, ahhoz ne nyúlj. Minden lépés visszavonható.
- Bővíts, ne írj újra. A régi tervek nyíljanak meg. Tesztet ne törölj és ne gyengíts.
- T: minden méret egész milliméter, az ismeretlen adat `null`. Módosítás csak a `commitOp` úton. Új fájl az `index.html`-be és az `sw.js` `FILES` listájába is. A lakás adatmodellje a `js/home.js` fejlécében van; ha változik, a leírást is írd át.
- T, 3D: előbb `docs/3D-KIVONAT.md`, a `docs/3D-SZABALYKONYV.md`-ből csak az érintett fejezet. Mindkettő kötelező.
- V: minden ár bruttó, alanyi adómentes. Az elfogadott ajánlatot nem írjuk át.

## Meddig

- Kis javítást egyben, alügynök nélkül csinálj. A több javítást tartalmazó kérés egy menet, a végén egy próba és egy új változatszám.
- Nagy munkánál egy indítás legfeljebb 3 feladat, feladatonként új alügynök. Utána állj meg: 3 sorban mi kész, mi maradt, mi a kérdés.
- Állj meg akkor is, ha szakmai válasz hiányzik és nincs mással haladni, vagy ha ugyanaz a hiba két javítás után is megmarad.
- A `main` ágra ne ments, és ne élesíts Szilveszter engedélye nélkül. V-ben a `main` élesít.

## Takarékosság

- Csak a feladathoz tartozó fájlt és részt olvasd, kereséssel. A `README.md`, a `NAPLO*.md` és a többi `TERV*.md` hosszú: egészben ne nyisd meg, csak keress bennük.
- Hosszú sorok és nagy fájlok vannak. Keresés: előbb csak hely (`rg -l`, `rg -no 'minta.{0,80}'`), utána csak a szükséges sorok (`offset`, `limit`). A `js/home-ui.js`, `js/app.js`, `css/app.css` és a `tests/*.test.js` fájlokat egészben ne olvasd be.
- V-ben a keresés a tervező másolatát kihagyja (`.ignore`); ha mégis kell: `rg --no-ignore`, vagy nézd T-ben.
- T tesztjei csak a hibát és a végeredményt írják ki; a sikeresek neve: `RESZLETES=1`.
- Ne vizsgáld át újra, ami itt készként szerepel.
- T, teszt: munka közben csak az új funkció tesztje, egyszer. Képernyőteszt név szerint: `node tests/home-screen.test.js <névrészlet>`. Próbaverzió előtt `node tests/home.test.js` és az átírt rész képernyőtesztje. A teljes tesztet élesítés előtt a GitHub futtatja.
- V, teszt: `python manage.py test tervezo`; mást csak akkor, ha azt is módosítottad.
- Naplóba feladatonként legfeljebb 2 mondat. Képernyőképet csak a megváltozott képernyőről.
