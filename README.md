# Elosztószekrény-tervező

Magyar nyelvű, telefonon és számítógépen is használható program elosztószekrények
megtervezéséhez, ellenőrzéséhez és dokumentálásához. Telepíthető webalkalmazás (PWA):
a telefon kezdőképernyőjére tehető, és első megnyitás után térerő nélkül is működik.

## Mit tud (4. változat)

Újdonság a 3. változathoz képest: a **Lakás** fül. A korábban mentett tervek változatlanul megnyílnak.

### Lakás

- Szobák bediktálva, beírva vagy tollal, ujjal, egérrel rajzolva; ajtó, ablak, átjáró. A házon belül faltól falig húzott válaszfal kettéosztja a szobát
- iPaddel beolvasott szoba (RoomVector, `.usdz`): falak, belmagasság, ajtók, ablakok; tetőtérnél a legnagyobb belmagassággal
- Alaprajz, forgatható 3D nézet és szobalista; a szerelvények és a nyílások 3D-ben is húzhatók
- Elosztó, dugalj, kapcsoló, lámpa, kiállás és kötődoboz kézzel lerakva; bármelyik eszköznél újra megfogható és arrébb tehető, a csövek követik
- Bojler: a lapján választható, van-e olcsó áram. Ha van, külön kis elosztóról (főkapcsoló, túlfeszültség-levezető, FI-relé, kismegszakító), saját csővel megy; ha nincs, a főelosztóról.
- Klíma, főzőlap (egy- vagy háromfázisú) és sütő saját jellel: saját kört kapnak, a kismegszakító és a keresztmetszet a teljesítményükhöz igazodik, kézi húzásnál és az automatikánál is; egyfázisú betápnál a háromfázisú főzőlapra szól
- Csövek falban, aljzatban, födémben: a fal mentén, 90 fokban, az aljzatban egyenesen is; méret csövenként (16–50 mm vagy saját), hossz számolva
- Vezetékek csövenként: darab és keresztmetszet, telítettség a felhasználó táblázata szerint (`js/home-data.js`, `ET.PIPE_FILL`), javaslat a körökből
- Körök hozzárendelése a szerelvényekhez, körönkénti szín és kiemelés
- „Egész lakás elkészítése”: a lerakott szerelvényekből egy gombnyomásra körök, kötődobozok, csövek a szükséges mérettel és vezetékek; előbb átnézhető, egy lépésben visszavonható
- Nyomvonal-ajánlások (sarok, nyílás, aljzat, húzódoboz, vastag cső vízszintes horonyban, fürdő): csak jeleznek, a határuk a Beállításokban átírható vagy kikapcsolható
- Az automatikus csövezés lapján legfelül választható, hol menjen a dugaljak és hol a lámpák csöve (falban, aljzatban, födémben), a gépek saját vagy közös csövön, és hány kötődoboz legyen egy szobában, szobánként is átállítva; addig csak előnézet látszik. Falban a cső a mennyezet alatt fut, a sarkokon át és az ajtók fölött; a kötődoboz mindig egy kapcsoló vagy dugalj fölött van, a sor utolsó dugalja az előző dobozból kap. Minden kapcsoló alá dugalj kerül (kikapcsolható), és a letett szerelvények egy vonalba igazodnak.
- Kezdőoldal: ház tervezése (kész 4 szobás mintaház berendezve vagy villany nélkül, vagy üres alaprajz), elosztószekrény tervezése, vagy korábbi terv folytatása ott, ahol abbamaradt.
- Helyére ugrás: a kapcsoló az ajtó közelébe téve vagy húzva a megadott távolságra áll (alapból 30 cm), a lámpa a helyiség közepére, keskeny folyosón mindig a középvonalra. Az Igazodás gombbal kikapcsolható.
- Szobából szobába a kapcsoló alatti dugaljnál megy át a cső, onnan fel a kapcsolóig és a fölötte lévő kötődobozig; minden szoba saját körrel, a csőméret az összes átmenő vezetékhez számolva. A dugaljak csöve választható: egymás után (fent vissza), dugaljanként dobozzal, vagy mindhez külön cső.
- A kapcsoló az ajtó szélétől 30 cm-re áll be (átírható, kikapcsolható), és az alatta lévő dugaljjal egyben mozog, 2D-ben és 3D-ben.
- Automatikus csövezés gombra, csillagpontosan: az elosztóból körönként egy cső, a szerelvények felfűzve, körönként legfeljebb egy kötődobozzal. Külön választható a lámpák és külön a dugaljak csövének útja: falban (a legkevesebb marással, faláttöréssel), aljzatban (az ajtókon át, 90 fokban vagy egyenesen) vagy födémben. Alapból a lámpák köre a födémben, a dugaljaké az aljzatban megy, így a falban függőlegesen, és a kapcsolók fölött a lámpa vonaláig kell marni. Az aljzatban a cső a fal mentén, a sarkokon át megy; minden kapcsolóhoz egyetlen cső fut, a lámpájától. Kiírja a marást és a faláttöréseket; egy lépésben visszavonható, a kézi csövekhez nem nyúl, csak ha a „Meglévő csövek újrahúzása” be van kapcsolva
- Ami egy úton megy, az egy csőben fut (Beállítások: „Ami egy úton megy”), a cső mérete a benne lévő vezetékekhez igazodik, amíg kézzel nem adsz meg másikat. Elágazás és méretváltás csak dobozban vagy szerelvénynél van.
- 3D-ben az elosztóból induló csövek sora: egyre (vagy bármelyik csőre) koppintva az egész útja kiemelve látszik, a többi halvány.
- Kapcsolók és lámpák párosítása közös betűvel a rajzon: egy betűhöz több kapcsoló és több lámpa is tartozhat; ahol egyértelmű, a program párosít
- 3D nyomvonal: a csövek egymás mellett, 3×D sugarú ívekkel; „Röntgen” kapcsoló a falak erősségének csúszkájával, a csövekben színes erekkel; „Automatikus nyomvonalépítés” gomb a kép alatt; hibalista, ahol egy sorra koppintva a kamera odaáll
- Túltöltött cső pirossal, nagyobb cső vagy párhuzamos második cső egy koppintással
- Az együtt futó csövek a rajzon egymás mellett látszanak, a kötegnél és az elosztónál a darabszámukkal
- Amit egy ablaknál, ajtónál vagy szobánál magasságnak beírsz, a többi ugyanolyan is megkapja; a külön átírt marad, a „Csak ennél” gomb visszaveszi, a Beállításokban kikapcsolható
- Az automatikus csövezés dobozos módja is választható: szobánként egy gerinccső és egy kötődoboz; itt választható a közös gerinc (egy cső az első kötődobozig, onnan a többi szoba) és a felfűzött dugalj
- Cső és vezeték hossza szakaszonként, a megadott csőméret, érszám és vezetékfajta szerint; átírható ráhagyással az anyagjegyzékbe és a kör kábelhosszába kerül. A kézzel beírt hosszt nem írja felül
- Bekötés egy koppintással, alaprajzon és 3D-ben: a lámpára, kapcsolóra vagy dugaljra koppintva az elosztótól minden ere bekerül a meglévő csövekbe, a lámpáé a kapcsolójával együtt; a körszám szegélye zöld, ha kész, narancs, ha még hiányzik valami; ahol nincs cső, ott a „Cső ide” gomb berajzolja. Csövezéskor a dobozból indulva egymás után csak a célokra kell koppintani
- Vezeték húzása pontról pontra („Erenként”), alaprajzon és 3D-ben: a meglévő csöveken megy végig, a kötődobozon egyben megy át, ahol elágazik, ott a program megköti; a kész húzás után a következő koppintás új kezdőpont; választható, hogy fázis, kapcsolt fázis, játszószál, nulla vagy föld menjen (kapcsolótól indulva a program ajánlja, utólag is átírható), és az is végpont, amin a cső csak átmegy; az egyszer kiválasztott vezetékfajta mindenhol érvényes, tételenként átírható
- A tervezés négy lépése (kiállások és körök, csövezés, vezetékezés, szekrény): a Lakás fülön látszik, hol tartasz, és mi a következő
- Körök javaslata a kör nélküli szerelvényekhez, vezetékek egy gombbal minden üres csőbe
- Elosztó elkészítése a lakás köreiből: kismegszakítók, FI-relék és a szekrény belső bekötése (kapcsok, levezető, FI-k, N- és PE-sínek), átnézés és jóváhagyás után, egy lépésben visszavonhatóan. Javaslat, a szakmai ellenőrzés a tiéd.
  Előtte öt kihagyható szakmai kérdés (keresztmetszetek, körök egy FI alatt, főkapcsoló, szerelvénydoboz, ráhagyás); amire nincs válasz, azt nem találja ki, hanem jelzi. A kézzel kötött vezetékhez nem nyúl
- Kötődoboz bekötése: látszik, melyik ér melyik csőből és körből jön; az azonos kör azonos szerepű és keresztmetszetű ereit a program köti össze, a többinél kiírja, miért nem; két koppintás összeköt, amit kézzel bontasz, bontva marad, a zárlatos kötést jelzi
- Hosszú nyomás (toll, ujj, egér) körön, szerelvényen, dobozon, csövön: kis ablak a kör, az erek, a keresztmetszet és a bekötés állapotával, alaprajzon, 3D-ben és a listákban
- Új kör a szerelvényről indítva a szoba nevét és a megfelelő típust kapja; az új szoba belmagassága az előzőé
- iPaden Apple Pencillel: a toll rajzol és mozgat, az ujj a nézetet tolja, a tenyér nem számít
- Még nincs benne: falnézet, a játszószálak számolása, a cső és a vezeték az anyagjegyzékben

### Elosztószekrény

A 3. változat óta a vezetékeket két csatlakozópont megnyomásával te kötöd be, a készülékek bármelyik üres helyre
tehetők, a főelosztó kapcsok különállók, PEN betáp is választható, és van villás elosztósín. A korábban mentett tervek és biztonsági
mentések megnyílnak: a körök ugyanahhoz az FI-hez tartoznak, a régi kötésekből fázisvezetékek lesznek. Az N és a PE a régi
tervekben nem szerepelt, ezeket az Ellenőrzés hiányként jelzi, amíg be nem kötöd.

- Projektadatok: megrendelő, cím, dátum, betáp (1F/3F) és módja (PEN vagy szétválasztva, N + PE), főbiztosító, egyidejűségi tényező
- Szekrény: sorok × modulok, falon kívüli / süllyesztett, IP védettség
- Szekrényrajz DIN-sínnel, valós modulszélességgel; egy készülék közepére koppintva megnyílik
  a szerkesztő ablak (adatok, mozgatás, másolás, törlés), a változás rögtön látszik a rajzon; mozgatás hosszan nyomva és ujjal húzva (telefon), egérrel húzva (gép) vagy gombokkal.
  Fektetett telefonon a szerkesztő a rajz mellett, jobb oldalt nyílik. A készülék sarkában pont jelzi az ellenőrzés eredményét: piros = hiba, narancs = figyelmeztetés, kék = javaslat
- Szabad elhelyezés: a készülék bármelyik szabad modulhelyre tehető, az üres hely megmarad (a feliratcsíkon is). A nyilak egy modult lépnek,
  foglalt szomszédnál helyet cserélnek; foglalt helyre húzva a szomszédok csak annyira mozdulnak, amennyire kell
- Bekötés két ponttal, a Szekrény lapon: nyomj meg egy csatlakozópontot (a készülék felső vagy alsó sávját), aztán a másikat, és a kettő össze van kötve;
  rögtön jöhet a következő pár. Az „Innen többet is” gombbal a kiindulás megmarad, így egy pontról sorban több is köthető. Egy vezetéket megnyomva törölhető. Magától semmi nem kötődik be (bekötési javaslatot a Lakás fülön, az „Elosztó elkészítése” lapon kérhetsz), hibás kötésnél (például L és N között) üzenet mondja meg az okot
- Sorba kötés egy mozdulattal: a kijelölt pontról (például az FI alsó L pontjáról) ujjal vagy egérrel végighúzva a többi ponton, felengedéskor mind bekötődik.
  Kijelölés nélkül is indítható: tartsd a pontot kb. 0,25 mp-ig, amíg megnő, és húzd (0,4 mp után már a készülék emelkedik meg). Minden pontra külön vezeték megy a kiindulópontról,
  mint az „Innen többet is” gombnál. Húzás közben látszik a leendő kötés és a darabszám, a szélen a rajz görög; ami nem köthető, kimarad, és a végén üzenet sorolja fel. Egy visszavonás az egészet visszavonja
- Csatlakozópontok a készülékek tetején és alján: L (3 fázisnál L1, L2, L3), N és PE; az L1 fekete, az L2 barna, az L3 szürke (egy fázisnál az L fekete), az N kék, a PE zöld.
  A képernyőn minden fázis folytonos vonal, nyomtatva az L2 szaggatott, az L3 pontozott, hogy fekete-fehérben is megkülönböztethető legyen. A színek a `js/data.js`-ben, az `ET.WIRE_LOOK`-ban vannak.
  Az FI-k és a köreik azonos színű, számozott jelet kapnak. A bekötetlen készüléken ✕ van. A „Vezetékek” kapcsoló a nyomtatott rajzra is hat
- Áramút kiemelése: egy készülék közepére nyomva, amíg a szerkesztője nyitva van, a hozzá vezető vezetékek a betáptól erős színűek, a többi elhalványul;
  FI-nél, kapocsnál és kapcsolónál az általa táplált rész is látszik, nulla- vagy PE-sínnél a rákötött vezetékek
- PEN betáp: az Adatok lapon választható; ilyenkor a szétválasztást a kapcsoknál te kötöd be, vagy a bekötési javaslattal együtt kerül be
- Főelosztó kapcsok: 1 fázisnál L, N, PE, 3 fázisnál L1, L2, L3, N, PE, külön mozgatható készülékek, egyenként 2 modullal (átállítható)
- Villás elosztósín (1P, 2P, 3P, 3P+N): egy sor több készülékét köti össze egyszerre; a hossza modulban állítható, a villái egyenként kihagyhatók
- Nulla- és PE-gyűjtősín (a „Továbbiak” listában): modulhelyet nem foglal, bármelyik sor fölé, közé vagy alá húzható; több is felvehető, például FI-nként külön nullasín.
  A furatszám (alapból 16), a hossz és a felirat állítható; egy furatba egy vezeték köthető, foglalt furat helyett a legközelebbi szabad választódik ki
- Körök N és PE: a rajz alatti „Körök N és PE” kapcsolóval (alapból ki) minden kör készüléke fölött megjelenik az elmenő kábel N és PE ere. Ugyanúgy köthető,
  mint a többi pont: ér, aztán a sín furata, vagy egy kijelölt sínről végighúzva a körökön. Ahol a készüléknek saját N pontja van (1P+N, 2P, 4P, kombi), ott csak a PE ér szerepel.
  Az egy sínről induló erek a rajzon közös, vastag kötegben futnak, de mindegyik külön furatot foglal. Kikapcsolva a kötések és a foglalt furatok megmaradnak, a kötési listában is benne vannak.
  A bekötésük nem kötelező: javaslat csak akkor jön, ha már van bekötött ér, és más köröknél kimaradt
- Készülékek: főelosztó kapocs, főelosztó sorkapocs 4P, N/PE sorkapocs-blokk, főkapcsoló, kézi átkapcsoló, túlfeszültség-levezető,
  FI-relé, FI/kismegszakító kombi (1P+N, 3P+N), kismegszakító (1P–4P), fázisjelző, jelzőlámpa, fogyasztásmérő, mágneskapcsoló,
  impulzusrelé, időkapcsoló, alkonykapcsoló, lépcsőházi automata, csengőtrafó, moduláris csengő, DIN dugalj, tápegység, vakfedél, egyéb
- Készülékszélességek: a felhasználó milliméteres táblázata szerint (`js/data.js`, `ET.WIDTH_MM`), készülékenként átállítható;
  a korábban mentett tervek készülékei a régi szélességüket tartják meg
- Készülékenként saját felirat (üresen a kör megnevezése kerül a rajzra és a feliratcsíkra), gyártó, típus/cikkszám és megjegyzés;
  az anyagjegyzékben az eltérő gyártójú vagy cikkszámú készülékek külön sorba kerülnek, külön árral
- Áramkörök táblázata: megnevezés, típus, fázis, kábel, hossz, teljesítmény, védő FI, FI szerint csoportosítva
- A tervek listájában minden tervnél a szekrény kis rajza látszik; telefonon a Szekrény fülön, a rajz fölött kis áttekintő mutatja, melyik részt látod, koppintással oda ugrik
- Automatikus ellenőrzés (tájékoztató, MSZ HD 60364 alapján + saját szabályok):
  bekötetlen csatlakozópont (a jelzésre koppintva a rajzon oda ugrik), kismegszakító–kábel, feszültségesés, 30 mA-es FI, EV-töltő FI típusa, FI terhelése és
  köreinek száma, fázisaszimmetria, főbiztosító, modulhely, tartalékhely, túlfeszültség-védelem
- Anyagjegyzék tartozékokkal, saját árlista (ár, gyártó/cikkszám), munkadíj, ÁFA, Excel (CSV) export. Fésűs sínt csak azokra a sorokra becsül,
  amelyek nincsenek vezetékkel vagy villás sínnel bekötve; a régi, csak fázissal bekötött tervek becslése változatlan
- Kötési lista a dokumentációban: vezetékenként, szerelési sorrendben, honnan hová megy; külön a villás sínek és a bekötetlen pontok
- Egyvonalas rajz: a tényleges kötésekből magától készül (betáp, főbiztosító, kapcsok, levezető, FI-k, kismegszakítók, körönként a név, fázis, kábel, hossz, teljesítmény), egyezményes rajzjelekkel.
  Mindig egy álló A4-es lapra fér, sok körnél arányosan kisebb. Az Anyag lapról külön is nyomtatható, és a dokumentációban is benne van; ami nincs bekötve, a rajz alján külön szerepel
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
| `js/oneline.js` | az egyvonalas rajz (SVG), képernyőtől független |
| `js/view3d.js` | a készülékek 3D rajza a szekrényben |
| `js/home.js`, `js/home-data.js`, `js/home-*.js` | a lakás adatmodellje és számításai (rajz, csövek, válaszfal, körök, vezetékek, mennyiségek, kötődoboz bekötése, kapcsoló–lámpa párok, automatikus csövezés, nyomvonal-ajánlások, a négy lépés és a szekrény összeállítása, diktálás) és a hozzájuk tartozó lapok |
| `js/home3d-tube.js` | a csövek térbeli rajza képernyő nélkül: szétterítés, ívek, erek |
| `js/home3d.js`, `js/home3d-edit.js` | a lakás 3D képe és szerkesztése |
| `js/home-ui.js`, `js/pen.js` | a Lakás fül kezelése, toll és ujj szétválasztása |
| `js/app.js` | képernyők és kezelés |
| `sw.js`, `manifest.webmanifest`, `icons/` | telepíthetőség és offline működés |
| `tests/core.test.js` | a számítások tesztjei, köztük a kézzel kiszámolt, jóváhagyott számpéldák |
| `tests/screen.test.js` | a képernyő tesztjei igazi böngészőben, telefon-, iPad- és gépméretben, köztük az egész munkamenet üres tervtől a dokumentációig |
| `tests/home.test.js`, `tests/home-screen.test.js` | a lakástervező számításainak és képernyőinek tesztjei |
| `TERV.md`, `TERV-toll.md`, `TERV-3d.md` | a lakástervező, a tollas kezelés és a 3D szerkesztés feladatlistája |
| `TERV-bekotes.md`, `NAPLO.md` | a bekötés kész feladatlistája és szakmai döntései, munkanapló |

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
node tests/home.test.js
node tests/home-screen.test.js
```

A képernyőtesztekhez Playwright és Chromium kell; ha nincs a gépen, a teszt üzenettel kihagyja magát.
Név szerint szűrhető, és részekre bontva egyszerre is futtatható, például `node tests/screen.test.js "teljes folyamat"` vagy `node tests/screen.test.js ujjal`. A teljes futtatás sorszám szerint is felosztható: `--resz=2/6` a tesztek hat részéből a másodikat futtatja.

## Közzététel (GitHub Pages)

A repó Settings → Pages oldalán: Source = „Deploy from a branch”, Branch = `main`, mappa = `/ (root)`.
Pár perc múlva elérhető: `https://<felhasználónév>.github.io/elosztotervezo/`.

Új változat kiadásakor az `sw.js` elején a `VERSION` értékét növelni kell, hogy a telepített
alkalmazások is frissüljenek (most `v58`). Ha új fájl kerül a programba, a `FILES` listába is fel kell venni, különben hálózat
nélkül hiányozni fog. A telepített alkalmazás az első megnyitáskor még a régi változatot mutatja, közben letölti az újat;
a következő megnyitáskor már az új indul.
