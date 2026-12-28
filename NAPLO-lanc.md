# Napló: teljes lánc (TERV-lanc.md)

- 2026-12-28, indulás: az ág a v54-ről (5d6bfe6) indult, a számítási tesztek zöldek voltak (149 + 244).
- 2026-12-28, 1. feladat kész: „Elosztó elkészítése” átnézőlap (`ET.boardReview`, `ET.homeLacks` a js/home-plan.js-ben; a lap: js/home-plan-ui.js). A számok próbamásolaton futó `ET.buildCabinet`-ből jönnek. Gyors teszt: 149 + 247 számítási és a lépéses képernyőtesztek zöldek; a teljes képernyőcsomag nem futott.
- 2026-12-28, 2. feladat kész: öt kihagyható kérdés és belső bekötés egy elfogadással (`js/board-wire.js`: `ET.acceptBoard`, `ET.wireBoard`, `ET.neutralMix`); a program vezetékein `by: 'terv'` és `cs`. 150 + 255 számítási és a lépéses, elosztós, kötési listás képernyőtesztek zöldek; az FI-től minden kismegszakítóhoz külön vezeték megy, nem fésűs sín (Szilveszterre vár).
- 2026-12-28, 3. feladat kész: „Elosztó frissítése” (`js/board-diff.js`: `ET.boardDiff`, `ET.applyBoardDiff`; pillanatkép: `p.boardFrom`), kétirányú ugrás a kiállás és a kismegszakító között; 150 + 259 számítási és az érintett képernyőtesztek zöldek, a teljes képernyőcsomag az ágon még nem futott.
- Megállás a 3 kör után. Következő: 4. feladat (a válaszok a `p.board`-ban vannak). Nyitott: FI és kismegszakítók között külön vezeték vagy villás sín.
- 2026-12-28, Szilveszter javítása kész: kapcsok → levezető → főkapcsoló → FI-k → kismegszakítók, a szekrényben és a bekötésben is; a főkapcsoló helyét már nem kérdezi. 150 + 260 számítási és 6 képernyőteszt zöld.
- 2026-12-28, 4. feladat kész: szerelvények, dobozok, keretek és vezeték szerep szerint az anyagjegyzékben (js/home-bom.js), 150 + 264 számítási teszt és az érintett képernyőtesztek zöldek. Szilveszter döntése: az FI-t és a kismegszakítókat villás sín kösse össze, ezt külön lépés építi be.
