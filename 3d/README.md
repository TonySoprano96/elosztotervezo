# 3D nézet – előkészítés

`fi-rele-minta.html`: önálló, forgatható 3D FI-relé DIN-sínen (WebGL, külső könyvtár nélkül).
Még nincs bekötve a programba.

## Kész

- Megjelenítő: forgatás, nagyítás, fények, feliratok
- FI-relé 2P és 4P kivitelben, állítható áram, érzékenység és típus, fel- és lekapcsolható kar
- DIN-sín, sorkapcsok, letört élű alaptest (`prism`, `box`, `cyl`, `quad` függvények)

## Hátravan

1. A megjelenítő és a készülékrajzok kiemelése külön fájlba (`js/view3d.js`)
2. A többi készülék a `js/data.js` típusai szerint
3. Teljes szekrény: több sor, ház, ajtó
4. „3D nézet” gomb: a megnyitott terv kirajzolása, csak olvasással
5. Gyorsítás 40–50 készülékhez, kipróbálás telefonon

## Szabályok

- A méretek közelítők: 18 mm/modul, 85 mm magas; a nyomtatott feliratcsík ettől független.
- Általános formák, gyártói logó és termékmásolat nélkül. Gyártó és cikkszám adatként szerepel.
- A szerkesztés és a bekötés a 2D nézetben marad.
