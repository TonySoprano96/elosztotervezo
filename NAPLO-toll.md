# Napló: tollas szerkesztés

- 2026-12-22: az ág a ralph/lakastervezo 456e145 állapotából indult.
- 2026-12-22, 1. feladat kész: js/pen.js (Pen.use/down/owned/fingers), a Szekrény fülön használva. Tenyér: ami a toll lent léte alatt vagy a felemelése után 500 ms-on belül ér le (választott érték, iPaden ellenőrizendő). A szekrényrajzról indított tollhúzás nem görget, az az ujjé. Teljes teszt: 145 + 83 számítási, 188 + 121 képernyőteszt rendben.
  - INGADOZÓ TESZT: a tests/core.test.js egyszer elbukott (assert, a hibaüzenet eleje nem maradt meg), utána több tucat futásban sikeres. A core.js és a teszt ebben a feladatban nem változott. Kiadás előtt meg kell keresni az okát.
  - Valódi iPaden ellenőrizendő: lent lévő tenyér mellett a rajzon kívüli gombok tollal megnyomhatók-e.
- 2026-12-22, 2. és 3. feladat kész: a Lakás fülön is a js/pen.js szűr (több oldalt is kiszolgál), a toll 6 képpont után fog, a tenyér nem számít. Az első tollhasználat után rajzoló eszköznél az ujj tol és nagyít, a „Rajzolás ujjal” kapcsolóval újra rajzol (et.pen, et.penfinger a böngészőben). A „Lakás fülön szűrés nélkül” átmeneti teszt a Körök fülre került. Teljes teszt: 145 + 96 számítási, 188 + 144 képernyőteszt rendben. A core.test.js korábbi egyszeri hibája 60 futásból egyszer sem jött elő.
  - MEGÁLLÓ: a felhasználó iPaden, valódi tollal próbálja. Ellenőrizendő: a legelső tollhasználat előtt letett tenyér; lent lévő tenyér mellett a rajzon kívüli gombok.
