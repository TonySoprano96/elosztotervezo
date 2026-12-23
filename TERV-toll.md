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

Szilveszter 2026-12-22-én („Következő lépés”) elindította.

- A beírt vagy bediktált adatot a program magától nem írja át; amit a felhasználó maga húz vagy ír át, az változik. Nem tilt, csak figyelmeztet, ahogy ma is.
- Minden új művelet egy lépésben visszavonható. Ujjal, egérrel és telefonon is használható, de a mostani mozdulatok megmaradnak.

- [x] 4. Megfogható pontok a kijelölt elemen
  - Kész, ha: Kijelölésnél egy koppintás kijelöli a szobát (vagy a falat, nyílást, szerelvényt), és ezen megfogható pontok jelennek meg: a szoba minden falának közepén a fal tolásához, a nyílás két végén a szélességéhez; a pont tollal és egérrel azonnal, ujjal is tartás nélkül húzható; látható mérete legalább 14, a megfogható területe legalább 44 képpont, és kis elemnél sem takarják egymást úgy, hogy valamelyik ne lenne elérhető; húzás közben élőben látszik a méret; a nyílás szélessége nem lóghat le a falról és nem lóghat a szomszéd nyílásba; tollal lebegtetve előre kiemelődik, amit a toll megfogna, és ez a tervet nem módosítja
- [x] 5. A rajzon lévő méretszám megnyomható, és helyben átírható
  - Kész, ha: Kijelölésnél a falak és a kijelölt nyílás méretszámára koppintva a szám mellett kis ablak nyílik nagy (legalább 48 képpontos) számbillentyűkkel, vesszővel, törléssel, Mégse és Kész gombbal, iPaden a rendszer billentyűzete nélkül; a 4,2, a 4,20 és a 420 cm-ben is megadható; ugyanazt az utat járja, mint az adatlap mezője (szomszéd szobák, záró hiba, figyelmeztetés); érvénytelen értéknél a terv nem változik, és érthető szöveg jön; az ablak a képernyőn belül marad, a számot nem takarja; gépen billentyűzettel is írható
- [x] 6. Kis menü a kijelölt elem mellett: adatok, másolás, törlés
  - Kész, ha: szobánál, nyílásnál, szerelvénynél és csőnél a hozzá illő gombok jelennek meg, legalább 44 képponttal, a képernyőn belül, az elem és a megfogható pontok takarása nélkül; húzás közben eltűnik; a törlés visszavonható, és ezt a program kiírja
- [x] 7. Két ujjal koppintva visszavonás, hárommal újra
  - Kész, ha: a Lakás és a Szekrény rajzán is működik; két ujjas nagyítás vagy tolás soha nem von vissza; tenyér és toll nem váltja ki; rövid szöveg jelzi, mi történt; félkész falnál és csőnél az utolsó pontot veszi vissza, mint a gomb
- [x] 8. iPaden több hely a rajznak
  - Kész, ha: 900 képponttól szélesebb képernyőn a bal menü egy gombbal ikonsávvá csukható, és ez megmarad; a Lakás fülön visszavonás és újra gomb a rajz mellett, kézközelben is van; a rajz a felszabadult helyet kitölti; a Lakás fülön a rajztól balra lapozható elemlista van (szobák, bennük az ajtók, ablakok, szerelvények, külön a csövek), amelyre koppintva az elem a rajzon kijelölődik és láthatóvá válik; a kijelölt elem adatlapja jobbra nyílik; mindkét oldal becsukható, és a rajznak 1194 képpont szélesen legalább 560 képpont marad; telefonon nincs változás
- [x] 9. Próbaverzió iPadre, teljes teszt

**Megálló: a felhasználó az iPadjén kipróbálja a 2. lépést.**

- [x] 10. Javítás az első iPades próba alapján (2026-12-23)
  - Kész, ha: a méretszám rajzoló eszköznél is koppintásra átírható; tollhasználat után a számmezők is a program saját számbillentyűivel írhatók; a kijelölt nyílás és szerelvény ujjal is tartás nélkül húzható; a villás sín húzható; nyitott szerkesztő mellett is megfogható a készülék
