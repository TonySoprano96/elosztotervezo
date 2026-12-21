# Elosztószekrény-tervező

Magyar nyelvű, telefonon és számítógépen is használható program elosztószekrények
megtervezéséhez, ellenőrzéséhez és dokumentálásához. Telepíthető webalkalmazás (PWA):
a telefon kezdőképernyőjére tehető, és első megnyitás után térerő nélkül is működik.

## Mit tud (1. változat)

- Projektadatok: megrendelő, cím, dátum, betáp (1F/3F), főbiztosító, egyidejűségi tényező
- Szekrény: sorok × modulok, falon kívüli / süllyesztett, IP védettség
- Szekrényrajz DIN-sínnel, valós modulszélességgel; egy készülékre koppintva megnyílik
  a szerkesztő ablak (adatok, mozgatás, másolás, törlés), a változás rögtön látszik a rajzon; mozgatás hosszan nyomva és ujjal húzva (telefon), egérrel húzva (gép) vagy gombokkal
- Vezetékek a rajzon: minden kapcsolat vonalként látszik, FI-nként külön színnel és számmal, B = főbetápról, E = főelosztó kapocsról (a szín csak azonosító, nem érszín),
  a bekötetlen készüléken ✕ jel; a „Vezetékek” kapcsolóval elrejthető, a nyomtatott rajz is ezt követi
- Kötés mód: koppintás a forrásra (főbetáp, FI vagy más készülék), majd sorban arra, amit ellát; újabb koppintás bont.
  Ugyanez a szerkesztő ablakban is állítható, minden készüléknél („Honnan kap betápot”)
- Főelosztó kapocs: ide érkezik a betáp, és innen mennek a vezetékek az FI-relékhez; 1 fázisnál 3 (L, N, PE), 3 fázisnál 5 kapocs
  (L1, L2, L3, N, PE), kapcsonként 2 modullal számolva (átállítható). Az új terv és a sablonok ezzel indulnak, a régi tervekbe kézzel vehető fel
- Készülékek: főelosztó kapocs, főkapcsoló, túlfeszültség-levezető, FI-relé, FI/kismegszakító kombi, kismegszakító,
  fázisjelző, almérő, mágneskapcsoló, impulzusrelé, időkapcsoló, lépcsőházi automata,
  csengőtrafó, tápegység, vakfedél, egyéb
- Készülékenként saját felirat (üresen a kör megnevezése kerül a rajzra és a feliratcsíkra), gyártó, típus/cikkszám és megjegyzés;
  az anyagjegyzékben az eltérő gyártójú vagy cikkszámú készülékek külön sorba kerülnek, külön árral
- Áramkörök táblázata: megnevezés, típus, fázis, kábel, hossz, teljesítmény, védő FI
- Automatikus ellenőrzés (tájékoztató, MSZ HD 60364 alapján + saját szabályok):
  bekötetlen készülék, kismegszakító–kábel, feszültségesés, 30 mA-es FI, EV-töltő FI típusa, FI terhelése és
  köreinek száma, fázisaszimmetria, főbiztosító, modulhely, tartalékhely, túlfeszültség-védelem
- Anyagjegyzék tartozékokkal, saját árlista (ár, gyártó/cikkszám), munkadíj, ÁFA, Excel (CSV) export
- Kötési lista a dokumentációban, a rajzéval azonos jelekkel: FI-nként a körök, külön a kombik, az FI nélküli és a bekötetlen körök,
  és minden készüléknél, honnan kap betápot; kikapcsolt vezetékeknél is megjelenik
- Nyomtatható / PDF dokumentáció és valós méretű feliratcsík (17,5 mm/modul)
- Sablonok („Lakás 1F”, „Családi ház 3F”), automatikus mentés a böngészőbe, mentés és megnyitás fájlból,
  visszavonás, teljes biztonsági mentés

## Felépítés

Nincs külső függőség és nincs fordítási lépés, sima HTML/CSS/JavaScript:

| Fájl | Mi van benne |
| --- | --- |
| `index.html` | az oldal váza |
| `css/app.css` | megjelenés (világos és sötét mód, nyomtatás) |
| `js/data.js` | készülékkatalógus, kör-típusok, alapbeállítások, sablonok |
| `js/core.js` | adatmodell, ellenőrzések, anyagjegyzék – képernyőtől független, más rendszerbe átvehető |
| `js/app.js` | képernyők és kezelés |
| `sw.js`, `manifest.webmanifest`, `icons/` | telepíthetőség és offline működés |
| `tests/core.test.js` | a számítások tesztjei (`node tests/core.test.js`) |
| `tests/screen.test.js` | a képernyő tesztjei; csak akkor fut, ha a gépen van Playwright, különben kihagyja magát; név szerint szűrhető, pl. `node tests/screen.test.js ujjal` |

A tervek fájlformátuma JSON (`*.elosztoterv.json`).

## Kipróbálás a saját gépen

```
python3 -m http.server 8000
```
majd böngészőben: http://localhost:8000

## Közzététel (GitHub Pages)

A repó Settings → Pages oldalán: Source = „Deploy from a branch”, Branch = `main`, mappa = `/ (root)`.
Pár perc múlva elérhető: `https://<felhasználónév>.github.io/elosztotervezo/`.

Új változat kiadásakor az `sw.js` elején a `VERSION` értékét növelni kell, hogy a telepített
alkalmazások is frissüljenek.
