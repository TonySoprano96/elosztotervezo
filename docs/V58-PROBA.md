# Wirelumo v58 – elkülönített próbaverzió

Alap: `ralph/teljes-lanc` v57, `7eb48fdcad80519a0a63269d759cf501f1d2cf32`. A fő ágba nem egyesíthető külön jóváhagyás nélkül. Nem élesítési csomag.

- `home-box.js`, `home-box-ui.js`: teljes kötési csoport ellenőrzése és atomi elutasítás, örökölt hibás adatok megőrzése és jelzése, érvégazonosítós követés.
- `home3d-edit.js`, `home3d-tube.js`, `home-ui.js`, CSS: egyedi ér kiválasztása csőből, középvonal menti kiemelés; folytonos rögzített, szaggatott javasolt; nem módosítja a tervet.
- `tests/fixtures/vill-bim-001.json`: 130 m² nettó lakótér + 24 m² garázs, téglafalazat, 3×32 A, 30 kör, 69 szerelvény, 68 cső, 8 kötődoboz; fiktív referencia, nem kivitelezési terv. A valós fogyasztási és védelmi adatok hiányoznak.
- Offline próba előállítása a repó gyökeréből: `python3 tools/build-v58-preview.py`. A fájl közvetlenül böngészőben fut, mintát nyit, saját tárolókulcsokat használ, nem regisztrál service workert.

## Ellenőrzések

Helyi Node és Playwright/Chromium: 150 core, 283 lakás-motorteszt; 11 referencia-ellenőrzés; 3 kötési motor- és 1 érgeometria-teszt; 5 kötési képernyőteszt; 2 meglévő 3D csőregresszió, 2 új érkövetési böngészőteszt; 3 méretes beépített próba smoke teszt. Nem teljes képernyős regressziós csomag, nem fizikai Safari/iPad mérés.

Futtatás: `node tests/core.test.js`, `node tests/home.test.js`, `node tests/v58-reference.test.js`, `node tests/v58-connections.test.js`, `node tests/v58-trace.test.js`, `node tests/v58-trace.test.js --browser`, `node tests/home-screen.test.js 'kötődoboz bekötése' '3d cső,'`, `node tests/v58-preview-screen.test.js` (előállított HTML-lel). Böngészős teszthez Playwright és Chromium kell.

## Jóváhagyási pontok

1. Szerelvények elérhetősége: minta tesztelt. 2. 2D/3D közös azonosítók: tesztelt. 3. Hossz/BOM: tesztelt. 4. Tiltott aljzati zóna: tesztelt; tetszőleges teherhordó/egyéb BIM-szerkezet nincs teljes körűen validálva. 5. Interaktív hibás kötés: tesztelt; nyers örökölt import kompatibilis. 6. Rögzített/átmenő/ág/javasolt: motor és 3D megjelenítés tesztelt. 7. Kézi módosítás megmarad: tesztelt. 8. Mentés/visszaolvasás: tesztelt. 9. Fáziskiosztás, szintetikus terhelésszámítás: tesztelt; tényleges kW/A terhelés nem igazolt. 10. Három emulált képernyőméret: tesztelt, fizikai eszközök nem. 11. Dokumentáció és belső anyagjegyzék: tesztelt; külső vállalatirányítási ajánlatadás nincs végponttól végpontig tesztelve.
