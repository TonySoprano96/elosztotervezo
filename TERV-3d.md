# Terv: szabad szerkesztés 3D-ben

Állapot: a felhasználó 2026-12-22-én elindította. Előre készül az 5. és a 6. feladat, mert csak a `js/home3d.js`-t érinti; a többi az „Előfeltétel” teljesülésére vár. Addig az ág: `claude/project-thread-015j33`.

Cél: a felhasználó a lakást 3D-ben is szabadon alakítja: megfogja a falat, ajtót, dugaljat vagy csövet, és oda húzza, ahová akarja, a beírt adatai pedig megmaradnak.
Teszt: `for f in tests/*.test.js; do node "$f" || exit 1; done` (a képernyőtesztek `--resz=1/4` … `--resz=4/4` kapcsolóval párhuzamosan is futtathatók)
Gyors teszt: `node tests/core.test.js && node tests/home.test.js`, és az érintett képernyőtesztek név szerint: `node tests/home-screen.test.js <névrészlet>`
Napló: `NAPLO-3d.md`. A lakástervező terve a `TERV.md`, a tollas szerkesztésé a `TERV-toll.md`; ezeket itt ne módosítsd.

**Kötelező olvasmány minden alügynöknek, a munka előtt: `docs/3D-KIVONAT.md`, és a `docs/3D-SZABALYKONYV.md`-ből a feladatot érintő fejezet.**

## Mikor sikeres

1. iPaden, tollal egy dugalj 3D-ben átkerül egyik falról a másikra, és ott van, ahová a felhasználó tette.
2. Egy fal eltolásakor a rajta lévő ajtó és dugalj vele megy, a cső követi, a hosszak újraszámolódnak.
3. Amit a felhasználó beírt vagy bediktált, azt a program magától nem írja át.
4. Bármi bárhová tehető. A program figyelmeztet, de otthagyja.
5. Az alaprajz, a falnézet és a 3D mindig ugyanazt mutatja.
6. Húzás közben a kép nem akad.

## Előfeltétel: mikor indulhat

Ez a terv más munkák eredményére épül. A sorrend:

1. `TERV.md` 11. és 12. feladat: a nyomvonal adatai és kézi berajzolása
2. `TERV-toll.md` 1. lépés: a toll, az ujj és a tenyér megkülönböztetése, és a felhasználó próbája
3. `TERV-toll.md` 2. lépés: megfogható pontok, helyben átírható méret, kis menü
4. `TERV.md` 10. és 13. feladat: falnézet, a nyomvonal 3D-ben
5. **ez a terv**
6. `TERV.md` 3. szakasz (14–20.): mennyiségek. Előbb is mehet, de ezzel egyszerre nem, mert ugyanazokat a fájlokat írják

A vezénylő indulás előtt ellenőrzi, hogy az 1–4. pont ki van pipálva. Ha valamelyik hiányzik, ne kezdje el, hanem írja meg a felhasználónak, mi hiányzik.

**Ág:** `ralph/szabad-3d`, abból az ágból indítva, amelyikben a lakástervező és a tollas munka is benne van. Ha külön ágon vannak, a vezénylő egyesíti őket az új ágon. Ide kerül még:

- a `claude/project-thread-7n47ug` ág (a finom kismegszakító, a grafika mintája; csak a `js/view3d.js` változik)
- a `claude/project-thread-015j33` ág (ez a terv, a szabálykönyv és a `CLAUDE.md`)

Egyesítés után a teljes teszt fut, és csak utána indul az 1. feladat. A nyomvonal adatait és függvényeit az alügynök a `js/home.js` fejlécéből ismeri meg: a terv írásakor ezek még nem voltak készen, ezért itt nincs függvénynév.

## A felhasználó döntései (2026-12-22)

- Szerkesztés 3D-ben is: fal, ajtó, szerelvény, cső megfogható és odahúzható. Koppintás után a pontos méret beírható. Az alaprajz és a falnézet megmarad.
- A program nem tilt, csak szól.
- Az adatok megmaradnak. Fal húzásakor a rajta lévő ajtó és dugalj vele megy, a cső követi, a hosszak újraszámolódnak. Minden azonnal mentődik és visszavonható.
- Új méret beírásakor a rajz rögtön ahhoz igazodik. Ha emiatt valami nem fér el, a program megmutatja, és a felhasználó dönt.
- A grafika mintája a finomított 3D kismegszakító, és szabálykönyv készül hozzá.
- A cső szokásos útja a saját rajzán (2026-12-22, `/mnt/project-files/kepek/minta/cso-utja-mennyezet-alatt.jpg`): a dugaljtól függőlegesen fel, a mennyezet alatt végig a falban, majd függőlegesen le az elosztóba. 3D-ben ezt könnyen lehessen berajzolni és húzni. A program ettől még nem vezet útvonalat magától. A mennyezet alatti távolságot a lakástervező munka tisztázza, itt ne találj ki értéket.
- Minta a kinézethez (2026-12-22, négy Planimity-kép szöveg nélkül: `/mnt/project-files/kepek/minta/planimity-1` … `planimity-4`). A mi értelmezésünk, nem az ő szavai: áttetsző falak, amelyeken át a teljes csőhálózat látszik; körönként más színű cső; a függőleges szakaszok a szerelvényig lefutnak; alaprajz és 3D egymás mellett; elemlista balra, adatlap jobbra. A Planimity nevét, logóját, ikonjait és kódját nem vesszük át. A csövek magassága a felhasználó saját döntése szerint marad, nem a képek szerint. A fénykúpok és az esti nézet nem része a tervnek.
- Korábbról: mindent kézzel rajzol be, a program magától semmit nem helyez el és nem vezet útvonalat. A legfontosabb a könnyű szerkesztés iPaden, Apple Pencil Próval.

Ez felülírja a `TERV.md` egyik feltételezését, amely szerint a 3D csak megmutatja az eredményt.

## Feltételezések

A terv készítőjének javaslatai. Az indítással érvényesek, amíg a felhasználó mást nem mond.

- **F1.** Közös fal húzásakor a szomszéd szoba alapból megtartja a méretét, és arrébb tolódik (ma is így van). Húzás közben átváltható: „a szomszéd legyen kisebb”.
- **F2.** Ha a cső vége elmozdul, és a „derékszög” igazodás be van kapcsolva, a szomszédos töréspont vele csúszik, hogy a cső derékszögű maradjon. Kikapcsolva a töréspont a helyén marad, és a cső ferde lesz.
- **F3.** A falak derékszögűek, a lakás egyszintes, egy elosztóval, ahogy a `TERV.md`-ben. Ferde fal most sincs.
- **F4.** Ujjal előbb ki kell jelölni az elemet, és a kijelölt húzható; máshol az ujj a képet forgatja. Tollal az elem azonnal megfogható. Így forgatás közben semmi nem mozdul el véletlenül.

## A működés szabályai

Ezek minden feladatra érvényesek.

### Mi mozog mivel

| Amit mozgatsz | Vele megy | Helyben marad | Újraszámolódik |
| --- | --- | --- | --- |
| Fal | a rajta lévő ajtó, ablak, szerelvény, fali csőpont | a szomszéd falakon lévő elemek, az aljzatban és födémben lévő töréspontok | a két szomszéd fal hossza, terület, csőhossz |
| Közös fal | ugyanaz, mindkét oldalon; a közös ajtó egyszer | ami a többi falon van | F1 szerint |
| Egész szoba | minden, ami benne van, és az összekötött szobák | a többi szoba | az átnyúló cső hossza |
| Szerelvény, elosztó | a belé futó csövek vége | a cső többi pontja (F2) | csőhossz |
| Ajtó, ablak | közös ajtónál a túloldali párja | szerelvény, cső | figyelmeztetések |
| Csőpont | a benne találkozó csőszakaszok vége | minden más | csőhossz |

### Nem tilt, csak szól

Ezek megengedettek. Az elem ott marad és látszik, piros körvonallal és rövid szöveggel, és bekerül a teendők listájába:

- nyílás másik nyílásba lóg, lelóg a falról, vagy magasabb a szobánál
- szerelvény ajtóba, ablakba, átjáróba esik, túl van a falon, vagy a mennyezet fölött van
- cső nyíláson megy át, vagy kilép a falból, szobából
- két szoba egymásba lóg

Csak ez marad el, mert mértanilag nem értelmezhető. Ilyenkor az elem az utolsó jó helyen áll meg, és a program megmondja, miért:

- a szoba falai kereszteznék egymást, vagy egy fal elfogyna
- csőszakasz nulla hosszú lenne
- második elosztószekrény

### Beírt adat

- Beírt adat: amit a felhasználó számmal beírt vagy bediktált. Húzással keletkezett méret nem az.
- Beírt adatot csak a felhasználó saját mozdulata változtathat meg: ha átírja, vagy olyan elemet húz, amelytől az a méret függ. Ilyenkor húzás közben látszik: „beírt méret: 5,20 → 5,35 m”.
- Mellékhatásként, kerekítésként, igazodásként vagy megnyitáskor soha nem változik.
- Ismeretlen adat ismeretlen marad. Húzástól nem lesz belőle szám, kivéve azt, amelyiket éppen húzzák.

### Kézmozdulatok 3D-ben

| | Elemen | Üres helyen |
| --- | --- | --- |
| Toll | azonnal megfogja; rövid koppintás kijelöl | nem forgat; koppintás megszünteti a kijelölést |
| Egy ujj | koppintás kijelöl; a kijelölt elem húzható | forgat |
| Két ujj | nagyít és tol | nagyít és tol |
| Egér | kattintás kijelöl; a kijelölt elem húzható | forgat, jobb gombbal tol |

Amíg a toll a képernyőn van, a tenyér nem számít (`TERV-toll.md`). A megkülönböztetést a tollas munka közös modulja végzi, ne írj másikat.

## Feladatok

### 1. szakasz: az alapok és az első megfogható elem

- [ ] 1. A program nem tilt, csak szól
  - Ma több helyen tilt vagy eltüntet: `ET.moveWall` megáll a szomszéd fal első eleménél; `ET.slideOpening` nem enged átfedést; `tryOpening` és `twinWhy` elutasítja a beírt méretet; a 3D a hibás nyílást ki sem rajzolja („Itt addig nem látszik”); a `fixOpening` a negatív helyet megnyitáskor `null`-ra írja, tehát az adat elveszne
  - Kész, ha: a „Nem tilt, csak szól” lista minden sora alaprajzon húzással és számmal is megtehető, mentés és újranyitás után pontosan ugyanott van, alaprajzon és 3D-ben is látszik jelölve, és a teendők között szerepel; a három lehetetlen eset megáll és indokol. Az a mai teszt, amely a tiltást várja, az új szabályt várja, ugyanolyan szigorúan; a napló felsorolja, melyik teszt változott
- [ ] 2. A beírt adat jele
  - Az adatmodell megjegyzi, melyik méret beírt vagy diktált: fal hossza, belmagasság, nyílás és szerelvény helye, mérete, magassága, falvastagság
  - Kész, ha: beíráskor és diktáláskor a jel megjelenik, húzáskor az érintett méretről lekerül; mentés, fájl, másolás, visszavonás megőrzi; a régi tervek változatlanul megnyílnak, jel nélkül; egy teszt minden meglévő műveletet lefuttat, és ellenőrzi, hogy a műveletben nem érintett beírt adat nem változik
- [ ] 3. Minden együtt mozog
  - A „Mi mozog mivel” táblázat egy helyen, a `js/home-draw.js`-ben, képernyő nélkül
  - Kész, ha: a táblázat minden sorára van kézzel kiszámolt teszt; 500 véletlen műveletsor után (fal, szoba, nyílás, szerelvény, csőpont mozgatása) minden cső vége pontosan a szerelvényénél van, nincs elszakadt cső, a csőhossz egyezik az újraszámolttal, és a visszavonások végén a terv betűre az eredeti; az F1 és F2 mindkét állása tesztelve
- [ ] 4. Új méret beírása és az ütközések
  - Kész, ha: az új méret rögtön érvényes; ha emiatt valami nem fér el, lista jelenik meg elemenként („Az ablak a 2. falon 12 cm-rel lelóg”), három választással: marad így, igazítsd be, megnyitom; választás nélkül semmi nem változik tovább; az „igazítsd be” a legközelebbi jó helyre teszi, és ha nincs ilyen, megmondja; egyetlen visszavonás a méretet és a választásokat is visszaadja
- [x] 5. Mi van az ujj alatt: találat a 3D képen
  - A kamera számítása kikerül a `js/home3d.js` `open` függvényéből, hogy képernyő nélkül tesztelhető legyen. Új: képpontból sugár, sugárból elem és mm-ben megadott hely falon, padlón, mennyezeten
  - Kész, ha: 1000 véletlen kameraállásnál a pont → képpont → pont út 1 mm-en belül visszaér; a látható elem nyer a takarttal szemben; az áttetsző fal nem fogja el a mögötte lévő elemet; a kis elemek 22 képpontos körben is eltalálhatók; egymáshoz közeli elemeknél a legközelebbi nyer; a kép maga változatlan
- [x] 6. Folyamatos mozgás húzás közben (a csőpont kivételével; az a 10. feladatban készül el)
  - Az álló rész és a mozgó rész külön rajzolódik (szabálykönyv, 5. fejezet)
  - Kész, ha: a 8 szobás, 80 szerelvényes lakásnál egy szerelvény, egy ajtó, egy fal és egy csőpont mozgatásának programideje képkockánként legfeljebb 8 ms, négyszer lassított processzoron 16 ms; 200 képkocka alatt nem jön létre új WebGL-tároló; álló képnél nem rajzol; a `?meres` címmel megnyitott próbaverzió a képernyőn kiírja a képkockaszámot és a programidőt, hogy a felhasználó iPaden leolvashassa
- [x] 7. Kijelölés, és szerelvény húzása 3D-ben
  - A kijelölt elem kiemelve; az adatlapja ugyanaz, mint az alaprajzon; a kis menü is
  - Dugalj, kapcsoló, lámpa, kiállás, doboz, elosztó: a falon oldalra és magasságban is húzható, átvihető másik falra, másik szobába, falról mennyezetre, ha a fajtája engedi
  - Kész, ha: a „Kézmozdulatok” táblázat szerelvényre vonatkozó része tollal, ujjal, egérrel tesztelve; húzás közben látszik a távolság a fal két végétől és a padlótól; az igazodás (másik szerelvény, rács) ugyanaz, mint az alaprajzon, és kikapcsolható; koppintás után a pontos méret beírható; félbeszakadt mozdulatnál a terv nem változik; a cső vége húzás közben is követi; az alaprajz utána ugyanazt mutatja

**Megálló: próbaverzió. A felhasználó iPaden, tollal kipróbálja a dugalj húzását 3D-ben, és leolvassa a mérést. A többi elem ugyanezzel a mozdulattal készül, ezért ha itt valami kényelmetlen, most kell kijavítani.**

### 2. szakasz: minden megfogható

- [x] 8. Ajtó, ablak, átjáró 3D-ben (átfedésnél és lelógásnál egyelőre megáll és szól; az 1. feladat oldja fel)
  - Kész, ha: a falon húzható, másik falra átvihető; a két széle külön is húzható (szélesség), a teteje (magasság) és az ablak alja (parapet) is; közös ajtónál a túloldal követi; az ajtó nyitásiránya a kis menüből fordítható; átfedésnél figyelmeztet, de otthagyja
- [x] 8/b. Apró javítások 3D-ben
  - Kész, ha: közös ajtót másik falra húzva egész szoba nem mozdul el; ferdén látszó falra húzva a szerelvény sem akad el; a „Röntgen” kapcsoló (10. feladat első pontja) működik; az igazodás kapcsolója 3D-ben is elérhető; két ujjal koppintva 3D-ben is visszavon, hárommal újra
- [x] 9. Fal, szoba, belmagasság 3D-ben (fal kettéosztása, beugró, új szoba rajzolása egyelőre csak az alaprajzon)
  - Kész, ha: a fal a felületénél fogva tolható; a szoba a padlójánál fogva arrébb húzható; a fal felső élével a szoba belmagassága állítható; a fal egy pontján kettéosztható, így beugró készíthető, és a rajta lévő elemek a helyükön maradnak; húzás közben látszanak a változó hosszak és a terület, beírt méretnél a régi is; F1 átváltható; a két oldalról is elérhető falnál egyértelmű, melyik szoba falát fogja
- [x] 10. Cső 3D-ben
  - „Röntgen” kapcsoló: a falak, a padló és a mennyezet áttetsző, a csövek teljes hosszban, a kör színével látszanak, a függőleges szakaszok a szerelvényig és az elosztóig követhetők (minta: `planimity-3`, `planimity-4`)
  - Kész, ha: a csőpont a saját felületén húzható; két pont közé új pont tehető a cső megfogásával; pont törölhető; a pont átvihető falból aljzatba vagy födémbe, és a függőleges rész magától rendeződik; szerelvényhez húzva ráköthető, onnan leválasztható; húzás közben látszik a szakasz és a teljes cső nyers hossza; a felhasználó rajza szerinti út (dugaljtól fel, a mennyezet alatt a falban, le az elosztóba) 3D-ben berajzolható, és a vízszintes szakasza egyben is feljebb-lejjebb húzható, miközben a két függőleges vele nyúlik; a csőpont húzása is teljesíti a 6. feladat sebességét; a felületek külön kikapcsolhatók; a `TERV.md` „Számpéldák” 1–4. nyers hosszai 3D-ben összerakva is kijönnek
- [x] 11. Új elem letétele 3D-ben
  - Ugyanaz az eszközsáv, mint az alaprajzon
  - Kész, ha: minden szerelvény, nyílás és cső 3D-ben is letehető, a letétel előtt halványan látszik, hová kerül; szoba a padló síkján kihúzható; a magasság onnan jön, ahová tették, és utána számmal átírható; az eszközök állása nézetváltáskor megmarad
- [ ] 12. A nézetek együtt
  - Kész, ha: alaprajz, falnézet és 3D között váltva a kijelölés megmarad, és a kép az elemre áll; iPaden fektetve az alaprajz és a 3D egymás mellett is látható (minta: `planimity-2`), a csövek színe a kettőn azonos, és az egyikben húzott elem elengedéskor a másikban is ott van; kijelölt falra a 3D egy gombbal szemből ráfordul

**Megálló: próbaverzió. A felhasználó egy valódi lakást szerkeszt végig 3D-ben.**

### 3. szakasz: szebb kép

- [ ] 13. Fény, árnyék, anyagok a lakásban
  - A finom kismegszakító fényei és vetett árnyéka a lakás méretére hangolva
  - Kész, ha: a falak, a padló, az ajtók és az ablakok árnyéka valódi; világos és sötét módban is jól látszik minden; az áttetsző falak nem villognak; a 6. feladat sebessége megmarad; húzás közben az árnyék egyszerűbb lehet; a páros kép (régi és új) a felhasználónál van
- [ ] 14. Valósághű szerelvények (előtte: a felhasználó fotói)
  - Dugalj, sorolt dugalj, kapcsolók, lámpahely, kiállás, kötődoboz, elosztószekrény. Egy körben egy-két fajta
  - Kész, ha: mindegyik átment a szabálykönyv 6. fejezetén; közelről részletes, távolról egyszerű; amelyikről nincs fotó, az a mostani egyszerű formájában marad, és a zárójelentésben szerepel
- [ ] 15. Valósághű cső (előtte: egy fotó a használt gégecsőről)
  - Kész, ha: bordás, a töréspontokban íves, a szerelvénydobozba belefut; a 6. feladat sebessége megmarad; a kirajzolt ív a hosszszámítást nem változtatja meg
- [ ] 16. Végső ellenőrzés
  - Kész, ha: a teljes teszt sikeres; a teljes folyamat 3D-ben végigmegy iPad-, telefon- és gépméretben; a régi tervek változatlanul megnyílnak, a szekrény 3D rajza nem változott; hálózat nélkül elindul; az `sw.js` `VERSION`, a README és a szabálykönyv friss

## Most nem készül

- ferde fal, tetőtér, több szint, több elosztó
- séta belülről, virtuális valóság, bútor, burkolat
- automatikus csővezetés és automatikus elhelyezés
- a szekrény többi készülékének finomítása (a szabálykönyv szerint, külön körben)

## Amit a felhasználótól várunk

| Mi | Mikorra |
| --- | --- |
| Éles fotó szemből és oldalról: dugalj, kapcsoló, lámpahely vagy kiállás, kötődoboz, lakáselosztó | 14. feladat |
| Fotó a használt gégecsőről | 15. feladat |
| Próba iPaden, Apple Pencil Próval | a megállóknál |

## A Ralph-ciklus szabályai

- Egy indítás egy szakasz: az 1. legfeljebb 10, a 2. legfeljebb 8, a 3. legfeljebb 9 kör. A megállónál akkor is meg kell állni, ha maradt kör.
- Egy kör egy feladat. Összevonni csak a 14. feladaton belül szabad.
- Teljes teszt az 1–6., a 9., a 10. és a 16. feladat után kötelező, máskor legalább minden harmadik után.
- Az 1–13. feladathoz ne válassz egyszerűbb modellt: a 3D és a mozgatás számítás, nem csak kinézet.
- Látható 3D elemnél a szabálykönyv képes ellenőrzése miatt körönként legfeljebb hat kép készülhet. A többi feladatnál kettő. A páros képet a vezénylő is megnyitja.
- A megbízásba mindig kerüljön be:

```text
Először olvasd el a docs/3D-KIVONAT.md-t és a docs/3D-SZABALYKONYV.md-ből a feladatodat érintő fejezetet, majd a TERV-3d.md-ből „A működés szabályai” részt és a saját feladatodat, végül a NAPLO-3d.md-t.
A felhasználó villanyszerelő, iPaden, Apple Pencillel dolgozik. Neki az számít, hogy könnyű legyen szerkeszteni, és semmi ne vesszen el.
Nézd meg, melyik meglévő függvény csinálja már ugyanezt az alaprajzon. Azt használd.
Ha a szabály és a kód ellentmond, vagy hiányzik egy fotó, méret, szakmai érték: állj meg, és jelezd.
```

- A vezénylő a tesztek mellett ezt nézi meg minden körben: került-e mértani szabály a megjelenítőbe; van-e mozdulat, amely nem egyetlen visszavonható lépés; változott-e olyan beírt adat, amelyhez a felhasználó nem nyúlt.
- A fő ágra semmi nem kerül a felhasználó jóváhagyása nélkül.

## Indító szöveg

> Indítsd el a friss-ralph skillt a TonySoprano96/elosztotervezo tárolón, a TERV-3d.md alapján, az 1. szakasszal (1–7. feladat), legfeljebb 10 körben. Az ág: ralph/szabad-3d.
>
> Előbb ellenőrizd a TERV-3d.md „Előfeltétel” részét. Ha valami hiányzik, ne indulj el, hanem írd meg, mire várunk.
>
> Olvasd el a TERV-3d.md-t és a docs/3D-KIVONAT.md-t, a TERV.md helyett ezek érvényesek. Feladatonként új alügynök dolgozzon, egyszerre csak egy, és mindegyik a kivonat elolvasásával kezdjen. Mindent szabadon oda akarok tenni, ahová én akarom: a program ne tiltson, csak szóljon. Amit beírtam, azt magától ne írja át.
>
> Szakmai értéket és termékformát ne találj ki. A 7. feladat után állj meg, adj próbaverziót iPadre, és írd le röviden, mit nézzek meg. A fő ágra ne ments.

A 2. és a 3. szakaszt ugyanez a szöveg indítja, a szakasz számával, a feladatokkal (8–12., 13–16.) és a körök számával (8, 9).
