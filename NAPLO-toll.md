# Napló: tollas szerkesztés

- 2026-12-22: az ág a ralph/lakastervezo 456e145 állapotából indult.
- 2026-12-22, 1. feladat kész: js/pen.js (Pen.use/down/owned/fingers), a Szekrény fülön használva. Tenyér: ami a toll lent léte alatt vagy a felemelése után 500 ms-on belül ér le (választott érték, iPaden ellenőrizendő). A szekrényrajzról indított tollhúzás nem görget, az az ujjé. Teljes teszt: 145 + 83 számítási, 188 + 121 képernyőteszt rendben.
  - INGADOZÓ TESZT: a tests/core.test.js egyszer elbukott (assert, a hibaüzenet eleje nem maradt meg), utána több tucat futásban sikeres. A core.js és a teszt ebben a feladatban nem változott. Kiadás előtt meg kell keresni az okát.
  - Valódi iPaden ellenőrizendő: lent lévő tenyér mellett a rajzon kívüli gombok tollal megnyomhatók-e.
