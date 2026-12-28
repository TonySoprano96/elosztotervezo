# Napló: teljes lánc (TERV-lanc.md)

- 2026-12-28, indulás: az ág a v54-ről (5d6bfe6) indult, a számítási tesztek zöldek voltak (149 + 244).
- 2026-12-28, 1. feladat kész: „Elosztó elkészítése” átnézőlap (`ET.boardReview`, `ET.homeLacks` a js/home-plan.js-ben; a lap: js/home-plan-ui.js). A számok próbamásolaton futó `ET.buildCabinet`-ből jönnek. Gyors teszt: 149 + 247 számítási és a lépéses képernyőtesztek zöldek; a teljes képernyőcsomag nem futott.
- 2026-12-28, 2. feladat kész: öt kihagyható kérdés és belső bekötés egy elfogadással (`js/board-wire.js`: `ET.acceptBoard`, `ET.wireBoard`, `ET.neutralMix`); a program vezetékein `by: 'terv'` és `cs`. 150 + 255 számítási és a lépéses, elosztós, kötési listás képernyőtesztek zöldek; az FI-től minden kismegszakítóhoz külön vezeték megy, nem fésűs sín (Szilveszterre vár).
