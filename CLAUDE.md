# Elosztószekrény-tervező – munkaszabályok

Magyar nyelvű, telefonon, iPaden és gépen futó webalkalmazás (PWA) egy villanyszerelőnek. Sima HTML, CSS és JavaScript: nincs külső könyvtár, fordítási lépés, szerver és hálózati hívás.

- **3D-hez nyúlsz (`js/view3d.js`, `js/home3d.js`, bármilyen WebGL)? Először olvasd el: `docs/3D-KIVONAT.md` (egy oldal).** A részletes `docs/3D-SZABALYKONYV.md`-ből csak a feladatot érintő fejezetet nyisd meg; a kivonat elején áll, mikor melyiket. Mindkettő kötelező.
- Tervek: `TERV.md` (lakástervező), `TERV-toll.md` (tollas szerkesztés, ha az ágon van), `TERV-3d.md` (szabad 3D szerkesztés), `TERV-bekotes.md` (kész). Csak azt kövesd, amelyiket a megbízásod megnevezi.
- **Kevés teszt (Szilveszter, 2026-12-27):** munka közben csak az új funkció saját tesztje fut, egyszer; próbaverzió előtt a `node tests/home.test.js` és az átírt rész képernyőtesztje. A teljes tesztet élesítés előtt egyszer a GitHub futtatja (`.github/workflows/tests.yml`), ne itt; hibánál csak a hibás teszt fut újra.
- Teljes teszt: `for f in tests/*.test.js; do node "$f" || exit 1; done`. Gyors teszt: `node tests/core.test.js && node tests/home.test.js`. Egy képernyőteszt név szerint: `node tests/home-screen.test.js <névrészlet>`, részekre bontva: `--resz=1/4`.
- A lakás adatmodellje a `js/home.js` fejlécében van leírva. Ha változik, a leírás ugyanabban a feladatban változik.
- Minden méret egész milliméter. A képernyőn méter vagy centiméter, tizedesvesszővel. Az ismeretlen adat `null`, sosem kitalált szám.
- Minden módosítás a `commitOp` úton megy, így mentődik és visszavonható.
- Szakmai értéket (magasság, mélység, keresztmetszet, határérték) ne találj ki. Ha hiányzik, állj meg, és jelezd.
- Új fájl az `index.html`-be és az `sw.js` `FILES` listájába is bekerül.
- Tesztet ne törölj és ne gyengíts. A fő ágra ne ments.
