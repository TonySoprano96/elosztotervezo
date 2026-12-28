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
- Honnan indulj: T-ben a `ralph/teljes-lanc` ágból, mert a `main` régi, a v54 még nincs benne. V-ben a `main` ágból. Mindig külön ágon dolgozz.

## Mi van kész (v54)

- T: alaprajz 2D-ben és 3D-ben, kiállások, körök, automatikus csövezés és vezetékezés, cső- és vezetékhossz, FI-javaslat, szekrény, egyvonalas rajz, kötési lista, anyagjegyzék, szekrénydokumentáció.
- V: a tervek projekthez mentve, térerő nélküli munka, anyagpárosítás, átadás az árajánlatba.

## Mit kell csinálni

Ha Szilveszter mást kér, azt csináld; ez a soron következő nagy munka.
Cél: alaprajz → elosztó → belső bekötés → teljes tervdokumentáció → árajánlat.
A részletek, a döntések és az állapot egy helyen: T, `ralph/teljes-lanc` ág, `TERV-lanc.md`. Kipipálni csak ott kell.

1. „Elosztó elkészítése” gomb, átnézőlappal (T)
2. Belső bekötés javaslata (T) – előtte Szilveszter válasza kell
3. Változáskövetés az alaprajz és az elosztó között (T)
4. Teljes anyagjegyzék, szerelvényekkel (T) – előtte Szilveszter válasza kell
5. Teljes tervdokumentáció PDF-ben (T)
6. Átvétel V-be, két külön résszel: alaprajz és nyomvonal, illetve elosztószekrény; közös terv, közös dokumentáció (V, kis részben T)
7. Végső próba a teljes láncon (T és V)

## Hogyan

- Szakmai értéket (keresztmetszet, magasság, mélység, határérték) és árat ne találj ki. Ha hiányzik, kérdezz, és a tőle nem függő feladattal haladj.
- A program javasol, Szilveszter fogadja el. Amit kézzel átírt, ahhoz ne nyúlj. Minden lépés visszavonható.
- Bővíts, ne írj újra. A régi tervek nyíljanak meg. Tesztet ne törölj és ne gyengíts.
- T: minden méret egész milliméter, az ismeretlen adat `null`. Módosítás csak a `commitOp` úton. Új fájl az `index.html`-be és az `sw.js` `FILES` listájába is. A lakás adatmodellje a `js/home.js` fejlécében van; ha változik, a leírást is írd át.
- T, 3D: előbb `docs/3D-KIVONAT.md`, a `docs/3D-SZABALYKONYV.md`-ből csak az érintett fejezet. Mindkettő kötelező.
- V: minden ár bruttó, alanyi adómentes. Az elfogadott ajánlatot nem írjuk át.

## Meddig

- Egy indítás legfeljebb 3 feladat, feladatonként új alügynök. Utána állj meg: 3 sorban mi kész, mi maradt, mi a kérdés.
- Állj meg akkor is, ha szakmai válasz hiányzik és nincs mással haladni, vagy ha ugyanaz a hiba két javítás után is megmarad.
- A `main` ágra ne ments, és ne élesíts Szilveszter engedélye nélkül. V-ben a `main` élesít.

## Takarékosság

- Csak a feladathoz tartozó fájlt és részt olvasd, kereséssel. A `README.md`, a `NAPLO*.md` és a többi `TERV*.md` hosszú: egészben ne nyisd meg, csak keress bennük.
- Ne vizsgáld át újra, ami itt készként szerepel.
- T, teszt: munka közben csak az új funkció tesztje, egyszer. Képernyőteszt név szerint: `node tests/home-screen.test.js <névrészlet>`. Próbaverzió előtt `node tests/home.test.js` és az átírt rész képernyőtesztje. A teljes tesztet élesítés előtt a GitHub futtatja.
- V, teszt: `python manage.py test tervezo`; mást csak akkor, ha azt is módosítottad.
- Naplóba feladatonként legfeljebb 2 mondat. Képernyőképet csak a megváltozott képernyőről.
