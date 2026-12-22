# Elosztószekrény-tervező

Magyar nyelvű, telefonon és számítógépen is használható program elosztószekrények
megtervezéséhez, ellenőrzéséhez és dokumentálásához. Telepíthető webalkalmazás (PWA):
a telefon kezdőképernyőjére tehető, és első megnyitás után térerő nélkül is működik.

## Mit tud (2. változat)

Újdonság az 1. változathoz képest: szerkesztés koppintásra, mozgatás ujjal, vezetékek a rajzon, kötés mód, főelosztó kapocs,
saját felirat, gyártó és cikkszám készülékenként, kötési lista a dokumentációban. A korábban mentett tervek és biztonsági mentések
változatlanul megnyílnak, a körök ugyanahhoz az FI-hez tartoznak, mint eddig.

- Projektadatok: megrendelő, cím, dátum, betáp (1F/3F) és módja (N + PE vagy PEN, csak rögzített adat), főbiztosító, egyidejűségi tényező
- Szekrény: sorok × modulok, falon kívüli / süllyesztett, IP védettség
- Szekrényrajz DIN-sínnel, valós modulszélességgel; egy készülékre koppintva megnyílik
  a szerkesztő ablak (adatok, mozgatás, másolás, törlés), a változás rögtön látszik a rajzon; mozgatás hosszan nyomva és ujjal húzva (telefon), egérrel húzva (gép) vagy gombokkal.
  Fektetett telefonon a szerkesztő a rajz mellett, jobb oldalt nyílik. A készülék sarkában pont jelzi az ellenőrzés eredményét: piros = hiba, narancs = figyelmeztetés, kék = javaslat
- Szabad elhelyezés: a készülék bármelyik szabad modulhelyre tehető, az üres hely megmarad (a feliratcsíkon is). A nyilak egy modult lépnek,
  foglalt szomszédnál helyet cserélnek; foglalt helyre húzva a szomszédok csak annyira mozdulnak, amennyire kell
- Vezetékek a rajzon: minden kapcsolat vonalként látszik, FI-nként külön színnel és számmal, B = főbetápról, E = főelosztó kapocsról (a szín csak azonosító, nem érszín),
  a bekötetlen készüléken ✕ jel; a „Vezetékek” kapcsolóval elrejthető, a nyomtatott rajz is ezt követi
- Kötés mód: koppintás a forrásra (főbetáp, FI vagy más készülék), majd sorban arra, amit ellát; újabb koppintás bont.
  Ugyanez a szerkesztő ablakban is állítható, minden készüléknél („Honnan kap betápot”)
- Főelosztó kapcsok: ide érkezik a betáp, és innen mennek a vezetékek az FI-relékhez; 1 fázisnál 3 (L, N, PE), 3 fázisnál 5 külön,
  egyenként mozgatható kapocs (L1, L2, L3, N, PE), egyenként 2 modullal számolva (átállítható). A fázisok kapcsai együtt egy forrásnak számítanak.
  Az új terv és a sablonok ezzel indulnak, a régi tervekbe kézzel vehető fel; a korábbi, egybefüggő kapocs megnyitáskor külön kapcsokra bomlik
- Készülékek: főelosztó kapocs, főelosztó sorkapocs 4P, N/PE sorkapocs-blokk, főkapcsoló, kézi átkapcsoló, túlfeszültség-levezető,
  FI-relé, FI/kismegszakító kombi (1P+N, 3P+N), kismegszakító (1P–4P), fázisjelző, jelzőlámpa, fogyasztásmérő, mágneskapcsoló,
  impulzusrelé, időkapcsoló, lépcsőházi automata, csengőtrafó, DIN dugalj, tápegység, vakfedél, egyéb
- A készülékek szélessége a felhasználó táblázata szerinti (`js/data.js`, `ET.WIDTH_MM`), készülékenként átállítható;
  a korábban mentett tervek készülékei a régi szélességüket tartják meg
- Készülékenként saját felirat (üresen a kör megnevezése kerül a rajzra és a feliratcsíkra), gyártó, típus/cikkszám és megjegyzés;
  az anyagjegyzékben az eltérő gyártójú vagy cikkszámú készülékek külön sorba kerülnek, külön árral
- Áramkörök táblázata: megnevezés, típus, fázis, kábel, hossz, teljesítmény, védő FI
- Automatikus ellenőrzés (tájékoztató, MSZ HD 60364 alapján + saját szabályok):
  bekötetlen készülék, kismegszakító–kábel, feszültségesés, 30 mA-es FI, EV-töltő FI típusa, FI terhelése és
  köreinek száma, fázisaszimmetria, főbiztosító, modulhely, tartalékhely, túlfeszültség-védelem
- Anyagjegyzék tartozékokkal, saját árlista (ár, gyártó/cikkszám), munkadíj, ÁFA, Excel (CSV) export
- Kötési lista a dokumentációban, a rajzéval azonos jelekkel: FI-nként a körök, külön a kombik, az FI nélküli és a bekötetlen körök,
  és minden készüléknél, honnan kap betápot; kikapcsolt vezetékeknél is megjelenik
- Nyomtatható / PDF dokumentáció (a szekrényrajz a jelmagyarázattal egy oldalra kerül, nagy szekrénynél sorok között törik) és valós méretű feliratcsík (17,5 mm/modul)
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
| `tests/core.test.js` | a számítások tesztjei, köztük a kézzel kiszámolt, jóváhagyott számpéldák |
| `tests/screen.test.js` | a képernyő tesztjei igazi böngészőben, telefon- és gépméretben, köztük az egész munkamenet üres tervtől a dokumentációig |
| `TERV.md`, `NAPLO.md` | feladatlista, szakmai döntések, munkanapló |

A tervek fájlformátuma JSON (`*.elosztoterv.json`).

## Kipróbálás a saját gépen

```
python3 -m http.server 8000
```
majd böngészőben: http://localhost:8000

## Tesztek

```
node tests/core.test.js
node tests/screen.test.js
```

A képernyőtesztekhez Playwright és Chromium kell; ha nincs a gépen, a teszt üzenettel kihagyja magát.
Név szerint szűrhető, és részekre bontva egyszerre is futtatható, például `node tests/screen.test.js "teljes folyamat"` vagy `node tests/screen.test.js ujjal`. A teljes futtatás sorszám szerint is felosztható: `--resz=2/6` a tesztek hat részéből a másodikat futtatja.

## Közzététel (GitHub Pages)

A repó Settings → Pages oldalán: Source = „Deploy from a branch”, Branch = `main`, mappa = `/ (root)`.
Pár perc múlva elérhető: `https://<felhasználónév>.github.io/elosztotervezo/`.

Új változat kiadásakor az `sw.js` elején a `VERSION` értékét növelni kell, hogy a telepített
alkalmazások is frissüljenek (most `v4`). Ha új fájl kerül a programba, a `FILES` listába is fel kell venni, különben hálózat
nélkül hiányozni fog. A telepített alkalmazás az első megnyitáskor még a régi változatot mutatja, közben letölti az újat;
a következő megnyitáskor már az új indul.
