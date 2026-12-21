# Napló

- 2026-12-21, 1. feladat kész: a mozgatás, másolás és törlés a `js/core.js`-ben van (`ET.fits`, `ET.moveDevice`, `ET.moveStep`, `ET.duplicateDevice`, `ET.removeDevice`), a képernyő ezeket hívja. 20 teszt rendben. Szekrényen kívüli sorba már nem lehet készüléket tenni, onnan kifelé igen.
- 2026-12-21, 2. feladat kész: `dev.feed` mező (készülék-azonosító / `'main'` / `null`), `ET.setFeed`, `ET.feedOf`, `ET.upstream`, `ET.rcdsOf`, `ET.circuitsUnder`, `ET.loadsUnder`. Az FI-ellenőrzések és az FI-terhelés ezt használják. 29 teszt rendben. Ha nincs `feed`, a betáp a régi szabályból (`circuit.rcd` vagy balra eső FI) számolódik.
  - A 3. feladatnak: a „Dugalj FI nélkül hiba” teszt közvetlenül a `circuit.rcd`-t írja egy sablonból készült terven.
  - A 9. feladatnak: közbeiktatott készülék a képernyőn még nem választható forrásnak.
  - Szakmai döntésre vár: (a) a bekötetlen kör beleszámítson-e a főbiztosító terhelésébe (most igen, mint eddig); (b) a más köröket is tápláló kismegszakítót vagy kombit ellenőrizzük-e a továbbvitt terhelésre (most nem).
- 2026-12-21, 3. feladat kész: megnyitáskor (böngésző, fájl, biztonsági mentés) és sablonból induláskor minden készülék tárolt `feed` kötést kap a régi szabály szerint (`storeFeeds`); új készüléknél az `ET.addDevice` tárolja el. 33 teszt rendben. A `circuit.rcd` a fájlokban maradt, de már nem számít.
  - Változott viselkedés: a meglévő körök elé tett vagy mozgatott FI nem veszi át magától a köröket, azokat át kell kötni.
  - A „Dugalj FI nélkül hiba” teszt előkészítő sora `ET.setFeed(..., 'main')` lett, az állítás változatlan.
  - A 4. feladatból hátravan: FI törlése után a körök „nincs bekötve” állapota és ennek jelzése az ellenőrzésben.
- 2026-12-21, 4. feladat kész: áthelyezéskor a kötés nem változik; törléskor (`ET.removeDevice`) a készülékről közvetlenül táplált készülékek „nincs bekötve” állapotba kerülnek, az ellenőrzés mindegyiket hibaként jelzi, visszavonásra a kötések visszaállnak. 37 teszt rendben. A véletlenszerű teszt várt értéke ehhez igazodott, minden más készüléknek továbbra is változatlannak kell maradnia.
  - A 9. feladatnak: FI, kombi és más nem kör készülék kötése a képernyőn még nem állítható.
  - A 10. feladatnak: a bekötetlen kör FI oszlopa a körlistában és a dokumentációban „–”, ugyanúgy, mint az FI nélkülié.
- 2026-12-21, 5. feladat kész: a rajzon egy koppintás megnyitja a szerkesztőt (alul dokkolt ablak, felette látszik a készülék), alján rögzített Törlés, Másolás, Balra, Jobbra, Kész gombokkal; a szöveg gépelés közben frissül a rajzon, és egy lépésben visszavonható. 37 számítási és 15 képernyőteszt rendben (`tests/screen.test.js`, Playwright nélkül üzenettel kimarad).
  - A 7. feladatnak: nyitott ablaknál a rajz készülékeit a `deviceAt` keresi meg, mert az ablak elfogja az érintést.
  - A 12. feladatnak: fektetett telefonon az ablak részben takarja a készüléket; valódi telefonon, képernyő-billentyűzettel még ki kell próbálni.
- 2026-12-21, 6. feladat kész: minden készüléknek van felirat, gyártó, típus/cikkszám és megjegyzés mezője (`dev.label`, `brand`, `article`, `note`). Üres feliratnál a kör megnevezése látszik a rajzon és a feliratcsíkon. Az anyagjegyzékben az eltérő gyártó vagy cikkszám külön sor; saját ár híján a gyártó nélküli tétel ára érvényes, jelölve. 43 számítási és 17 képernyőteszt rendben.
  - Nyitva: ha a cikkszám beírása után átírják a készülék adatait (például az áramerősséget), a régi cikkszám figyelmeztetés nélkül megmarad.
