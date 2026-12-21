# Napló

- 2026-12-21, 1. feladat kész: a mozgatás, másolás és törlés a `js/core.js`-ben van (`ET.fits`, `ET.moveDevice`, `ET.moveStep`, `ET.duplicateDevice`, `ET.removeDevice`), a képernyő ezeket hívja. 20 teszt rendben. Szekrényen kívüli sorba már nem lehet készüléket tenni, onnan kifelé igen.
- 2026-12-21, 2. feladat kész: `dev.feed` mező (készülék-azonosító / `'main'` / `null`), `ET.setFeed`, `ET.feedOf`, `ET.upstream`, `ET.rcdsOf`, `ET.circuitsUnder`, `ET.loadsUnder`. Az FI-ellenőrzések és az FI-terhelés ezt használják. 29 teszt rendben. Ha nincs `feed`, a betáp a régi szabályból (`circuit.rcd` vagy balra eső FI) számolódik.
  - A 3. feladatnak: a „Dugalj FI nélkül hiba” teszt közvetlenül a `circuit.rcd`-t írja egy sablonból készült terven.
  - A 9. feladatnak: közbeiktatott készülék a képernyőn még nem választható forrásnak.
  - Szakmai döntésre vár: (a) a bekötetlen kör beleszámítson-e a főbiztosító terhelésébe (most igen, mint eddig); (b) a más köröket is tápláló kismegszakítót vagy kombit ellenőrizzük-e a továbbvitt terhelésre (most nem).
