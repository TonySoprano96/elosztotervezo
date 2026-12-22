# Terv: könnyű szerkesztés iPaden, Apple Pencillel

Cél: a rajzok tollal, a képernyőre támasztott tenyérrel is megbízhatóan és könnyen szerkeszthetők iPaden.
Teszt: `for f in tests/*.test.js; do node "$f" || exit 1; done` (a képernyőtesztek `--resz=1/4` … `--resz=4/4` kapcsolóval párhuzamosan is futtathatók)
Gyors teszt: `node tests/core.test.js && node tests/home.test.js`, és az érintett képernyőtesztek név szerint: `node tests/screen.test.js <névrészlet>`

Jóváhagyva: a felhasználó, 2026-12-22 (mindkét lépés, webappként; natív alkalmazás nem készül). Az átnézés: https://claude.ai/artifact/RANx5JmkZmAtyiiEvLYsRy
Napló: `NAPLO-toll.md`. A lakástervező terve külön van: `TERV.md`; azt egy másik munka írja, itt ne módosítsd.

## Alapelvek

- A toll rajzol, megfog és köt; az ujj mozgatja és nagyítja a rajzot. A tenyér nem számít, amíg a toll a képernyőn van, és közvetlenül utána sem.
- Amíg a felhasználó nem használ tollat, ujjal és egérrel minden pontosan úgy működik, mint eddig. A telefonos használat nem változhat.
- Az iPad Safari a toll egyetlen érintését kétszer jelzi: pointer eseményként (`pointerType: 'pen'`) és utána touch eseményként is (`Touch.touchType: 'stylus'`). Egy mozdulatot csak egyszer szabad kezelni.
- Félbeszakadt mozdulatnál (touchcancel, pointercancel, háttérbe kerülés) a terv nem változik.
- Nincs külső függőség. Új fájl az `index.html`-be és az `sw.js` `FILES` listájába is bekerül.
- A Chromiumos teszt a tollat és a tenyeret mesterséges eseményekkel utánozza; valódi iPaden a felhasználó próbálja ki.

## Feladatok

### 1. lépés: megbízható toll

- [x] 1. A toll, az ujj és a tenyér megkülönböztetése, közös modulban, és használata a Szekrény fülön
  - Kész, ha: tollal a készülék és a sín nyomva tartás nélkül, azonnal húzható; húzás és kötés közben vagy előtte letett tenyér nem szakítja meg és nem módosítja a mozdulatot; a tenyér egyedül, közvetlenül tollhasználat után, nem köt, nem nyit meg és nem mozdít semmit; a toll rövid koppintása ugyanazt teszi, mint az ujjé, pontosan egyszer; a kijelölt pontról tollal is húzható sorba kötés; ujjal és egérrel a mostani tesztek változatlanul sikeresek
- [x] 2. Ugyanez a Lakás fülön (a lakástervező mostani futásának lezárása után, a `ralph/lakastervezo` friss állapotával)
  - Kész, ha: minden rajzeszköznél (szoba, falak, nyílások, szerelvények, nyomvonal) a tenyér sem eltüntetni, sem létrehozni nem tud semmit; tollal az ujj közben is mozgathatja a rajzot, ha a toll nincs lent; Kijelölésnél a toll azonnal megfogja a szobát, falat, nyílást, szerelvényt; ujjal minden a mostani
- [x] 3. Próbaverzió iPadre, teljes teszt

**Megálló: a felhasználó az iPadjén, valódi tollal kipróbálja az 1. lépést.**

### 2. lépés: könnyű szerkesztés

- [ ] 4. Megfogható pontok a kijelölt szobán, falon, nyíláson; a lebegő toll előre jelzi, mit fog meg
- [ ] 5. A rajzon lévő méretszám megnyomható, és helyben, nagy számbillentyűkkel átírható
- [ ] 6. Kis menü a kijelölt elem mellett: méret, másolás, törlés
- [ ] 7. Két ujjal koppintva visszavonás, hárommal újra
- [ ] 8. iPaden összecsukható bal menü, az eszközök kézközelben
- [ ] 9. Próbaverzió iPadre, teljes teszt

A 4–9. feladat részletes „Kész, ha” feltétele az 1. lépés próbája után kerül ide.
