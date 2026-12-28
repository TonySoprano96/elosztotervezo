# 3D szabálykönyv

Ez a részletes változat. Munka előtt a `3D-KIVONAT.md`-t olvasd el, innen csak a feladatot érintő fejezetet. A cél: a grafika egységes és valósághű legyen, iPaden folyamatosan mozogjon, és senkinek ne kelljen újra kitalálnia, hogyan készül.

A felhasználó 2026-12-22-én fogadta el, hogy a minta a finomított 3D kismegszakító. Amelyik számnál „célérték” áll, az a terv készítőjének javaslata, valódi iPaden még nincs mérve.

## 1. Hogyan épül fel

Két külön 3D rajz van. Ne vond össze őket, és ne tegyél be harmadikat.

| | Készülékek | Lakás |
| --- | --- | --- |
| Fájl | `js/view3d.js` | `js/home3d.js` |
| Mit rajzol | egy készülék a szekrényben, forgatva is | az egész lakás vagy egy szoba |
| Tengelyek | x jobbra, **y felfelé**, z a néző felé | x jobbra, **y lefelé** (mint az alaprajzon), z a padlótól felfelé |
| Mértékegység | mm | mm |
| WebGL-környezet | egy közös, minden készüléknek | egy, záráskor elengedjük |
| Csúcsonként | 11 szám (`S`): hely, irány, szín, textúrahely | 13 szám (`STRIDE`): hely, irány, szín, minta, mintahely, átlátszóság |

A lakás útja mindig ugyanaz, és egyirányú:

`p.home` (adat) → `ET.homeLayout` (szobák helye) → `ET.home3d` (modell, képernyő nélkül) → `ET.home3dMesh` (háromszögek, élek) → `engine` (WebGL) → kép

- **A 3D sosem tárol adatot.** Ami a képen látszik, az a `p.home`-ból számolódik. Ha valaminek a helyét 3D-ben állítják, a `p.home` változik, és abból lesz új kép.
- **A mértan képernyő nélkül számolható.** Ami kiszámolható, az a `typeof document` ellenőrzés elé kerül, és a `tests/home.test.js` vizsgálja. A megjelenítőben ne legyen mértani szabály.
- Az alaprajz és a 3D ugyanazt a falszámítást használja: `ET.homeWalls`. Ne írj másodikat.
- Az `ET.HOME3D_DRAW` értékei csak rajziak. Számításban nem használhatók, a tervbe nem kerülnek.

## 2. Hogyan készül egy 3D elem

A minta: a kismegszakító, `buildSwitch` a `js/view3d.js`-ben; 2026-12-23 óta minden készülék ezekből az építőelemekből áll. Képe: `/mnt/project-files/kepek/3d-kismegszakito-finom.png`. Új elem előtt nézd meg a képet és a függvényt is.

**Sorrend**

1. Fotó. Keresd meg a felhasználó fotóját: `/mnt/project-files/kepek/minta/`. Ha nincs róla fotó, **állj meg, és jelezd**. Emlékezetből ne formázz terméket.
2. Méret. Szélesség, magasság, mélység mm-ben, a fotó leírásából vagy a `js/data.js`-ből (`ET.WIDTH_MM`). Ha hiányzik, a fotó arányaiból becsüld, és írd mellé: „becsült, fotóról”.
3. Nagy forma. Oldalnézeti körvonal, benne a lépcső, a sín hornya, a ferde él. Ezután jönnek a kivágások, végül a részletek.
4. Anyag, felirat, árnyék.
5. Képes ellenőrzés (6. fejezet).

**Építőelemek.** Ezeket használd, ne írj helyettük újat:

| Mire | Függvény |
| --- | --- |
| Lekerekített körvonal | `outline([[y, z, sugár], …])`, az óramutatóval ellentétesen |
| Test a körvonalból, legömbölyített oldaléllel, valódi kivágásokkal | `solid(x0, x1, O, szín, élsugár, kivágások)` |
| Teljes készülékház vállal, középrésszel, csavarokkal, nevekkel, sínnel | `housing`, lépcsős házhoz `stepped` és `panel` |
| Süllyesztett csavar, kerek nyílás, vezetéknyílás | `well`, `bore` + `boreCut`, `port` |
| Billenőkar | `rockerFit` (hely), `rockerCuts` (kivágás), `rocker`, `rockers` (közös fogóval) |
| Forgatható kapcsoló | `knob` |
| Süllyesztett ablak, kijelző, rács, szellőzőrés | `windowCut`, `screen`, `grille`, `vents` |
| Lámpabúra, ovális jelző, nyomógomb | `dome`, `oval`, `button` |
| Forgatott, eltolt rész | `moved` |
| Felirat, rajzjel | `text`, `art`, ívelt felületre `curved` |
| Új típus felvétele | `TYPES` |

**Lekerekítés.** Valódi tárgynak nincs késéles sarka.

- Ház sarkai: 1–1,7 mm sugár, a homloklap alja 3 mm. Oldalél: 0,6 mm. Kar: legfeljebb 0,7 mm.
- Egy lekerekítés 3–6 lapból áll, az irányok csúcsonként simítva (`tri` az `ns` listával). Szögletes ív ne látsszon a szokásos nézetben.
- Pólusok között 0,14 mm hézag van, nem rajzolt vonal.

**Mélység.** Ami a fotón lyuk, az a modellben is lyuk: kivágás alja és fala, sötétedő takartsággal (alul 0,85–0,9). Lyukat sötét folttal ne helyettesíts.

**Anyagok.** A szín 0–1 közötti, a táblázatból:

| Anyag | Szín | Hogyan viselkedik |
| --- | --- | --- |
| Ház, matt műanyag | `SHELL` .865 .87 .86 | enyhén szemcsés, lágy fény, nem tiszta fehér |
| Kar, sötét műanyag | `ARM` .17 .185 .21 | nem tiszta fekete |
| Csavar, sín | .74–.80 szürke, fém jelző = 1 | a környezetet tükrözi |
| Kijelző, lámpabúra | fényes jelző = 2 | tükrözi a környezetet, élesen csillan |
| Jelzések | piros „I”, zöld „O” | a kar állása szerint látszik |

**Fény és árnyék.** Egy főfény van, bal felülről, a készülékhez rögzítve (`KEY`), és két lágy fénypanel. Az árnyék valódi vetett árnyék (`shadowMap`, 1024 képpont). A szekrényrajzon az árnyék lágyabb, hogy a ráírt jelek olvashatók maradjanak. A fényt elemenként ne állítsd: ha egy elem rossznak látszik, a formája vagy az anyaga rossz.

**Feliratok.** Ami a valóságban rajta van és segít: típus, pólus, áram, csatlakozók neve. Gyártói név és logó soha nem kerül a rajzra. Túl hosszú felirat kisebb lesz, nem lóg le.

## 3. Hogyan készül a lakás 3D-ben

- A falak tömör testek, valós vastagsággal. Ismeretlen vastagságnál jelképesek, és ezt a program kiírja.
- A külső fal a néző felől áttetsző. Két szoba közti fal csak akkor, ha a kép közepe (`kamera.at`) már túl van rajta: amelyik falra a néző rámegy, az teljes; eltoláskor 40 cm-en simán tűnik el, forgatáskor nem villan (`ET.home3dAlpha`; a fal kulcsában benne van a helye). Az áttetsző fal ajtaja, ablaka is halvány, és nem fogja el a koppintást. A „Szemből” gomb (`ET.home3dFront`) szembefordul egy fallal. Az áttetsző falak előbb csak mélységet írnak, így nem halmozódnak és nem villognak. Ezt a sorrendet ne változtasd meg.
- Röntgen (`kamera.xray`, a kapcsolója a kép fölött): minden fal, a padló és az aljzat áttetsző, a csövek mindenen át, teljes színnel. Csak a rajzolás sorrendje más (`through` a `js/home3d.js`-ben, az erősségek az `XRAY` táblában), új háromszög nem készül. Itt is érvényes: a fátyol előbb csak mélységet ír. Bekapcsolva a találatnál egyetlen fal sem takar.
- Hiányzó méret: csíkos fal vagy borostyánszín és „?” jel. Hibás helyen lévő elem: **ott látszik, ahová tették**, piros körvonallal. Eltüntetni tilos.
- **Ami az alaprajzon látszik, az 3D-ben is** (Szilveszter, 2026-12-28): új elemfajta csak akkor kész, ha mindkét nézetben látszik, kijelölhető, húzható, letehető és törölhető, ugyanazzal a szabállyal. A kád, zuhany, WC (`placeZone`, test: `kind: 'hely'`) magassága és formája csak rajzi (`DRAW.place`); csőrajzoláskor a találat átnéz rajtuk (`places`). A gépek az alaprajzi jelüket kapják (`.h3-gep`), testük fotó után lehet.
- Szerelvény a falon: a hátlapja pontosan a fal síkján van, a teste a szoba felé áll. Lebegés és belesüllyedés hiba.
- Két felület ne essen egy síkba, mert villog. Rátét legalább 1 mm-rel emelkedjen ki.
- A cső mindig kiemelt módon is látható, akkor is, ha falban, aljzatban vagy födémben fut. A három felület színben és vonalfajtában is eltér, ugyanúgy, mint az alaprajzon.
- A csövek szétterítése, íve és az erek helye a `js/home3d-tube.js`-ben van (`ET.tubeLanes`, `ET.tubePath`, `ET.tubeCores`, értékek: `ET.TUBE_DRAW`). Csak a rajz tolódik el: a cső adata, hossza és megfogási pontja a középvonal marad. A találat (`nearPipe`) a rajzolt vonalat keresi, és a valódi helyet adja vissza.
- A csövet a `PVS`/`PFS` árnyaló rajzolja a képernyőn állandó szélességgel; csúcsonként 16 szám (`TUBE`). A nagyítás csak egy szorzót állít (`ET.tubeScale`), új háromszög nem készül.
- Felirat csak szabad helyre kerül; ha a csövön vagy a szerelvény mellett nincs hely, távolabb, vezetővonallal (`.h3-lead`). Ha ott sincs, nem látszik.
- A hibalista egy sorára a kamera odaáll (`ET.home3dFocus`), a javítás külön gomb.
- A színek a `LIGHT` és `DARK` palettából jönnek. Új színt mindkettőbe vegyél fel.

## 4. Szerkesztés 3D-ben: közös szabályok

- **Egy szabály, egy helyen.** 3D-ből ugyanazt a függvényt hívd, mint az alaprajzról (például `ET.moveWall`, `ET.moveRooms`, `ET.snapFitting`). Ha hiányzik, a `js/home-draw.js`-be kerül, és mindkét nézet azt használja.
- **Kamera és találat a lakásban:** `ET.home3dCamera`, `ET.home3dSpot` (pont → képpont), `ET.home3dRay` (képpont → sugár), `ET.home3dOn` (sugár → hely falon, padlón, mennyezeten), `ET.home3dPick` (mi van az ujj alatt). Leírásuk a `js/home3d.js` fejlécében. Másikat ne írj; új megfogható test a `targets` függvénybe kerül; a csövet a `nearPipe` keresi, mert az vonal.
- **Húzás a lakásban:** `ET.home3dGrab` (megfogás) és `ET.home3dAim` (az ujj helyéből hely a tervben, tengelyzárral és igazodással) a `js/home3d-edit.js`-ben. Nyílásnál ugyanez a kettő, a megfogott éllel (`rész`); a fogópontok helye `ET.home3dGrips`, legalább 44 képpontra egymástól és az elem közepétől. A mutatókat csak a `js/home3d.js` figyeli, és a `Home3DEdit` objektumnak adja tovább; külön eseménykezelőt a 3D vászonra ne tégy.
- Mozdulat közben a terv nem változik, csak a kép. A terv elengedéskor változik, egyetlen visszavonható lépésben.
- Két ujjal koppintva visszavon, hárommal újra (`js/pen.js`), mint az alaprajzon. Az igazodás kapcsolója ugyanaz az állapot, mint az alaprajzon.
- Közös ajtó másik falra vagy szobába húzva: az összekötés megszűnik, a túloldala marad, szoba nem mozdul (`ET.home3dSet`).
- Félbeszakadt mozdulatnál (`pointercancel`, `lostpointercapture`, `webglcontextlost`, háttérbe kerülés, második ujj) minden visszaáll.
- Húzás közben a kamera nem mozdul.
- Az ujj ne takarja, amit mozgat: a méretek a kép szélén, olvashatóan látszanak.
- A program nem tilt, csak szól. Csak az marad el, ami mértanilag lehetetlen (a `TERV-3d.md` sorolja fel).

## 5. Sebesség

Mért kiindulás a fejlesztői gépen, 8 szobás, 80 szerelvényes lakással, 2026-12-22:

| | Teljes sebesség | Négyszer lassított processzor |
| --- | --- | --- |
| Modell (`ET.home3d`) | 2,3 ms | 8,7 ms |
| Háromszögek (`ET.home3dMesh`) | 27 ms | 104 ms |

Ez 19 892 háromszög. **Ezért húzás közben tilos az egész lakást újraszámolni**: egy képkockára 16 ms jut. Egy készülék a forgatható nézetben 12–31 ezer háromszög. A fejlesztői gépen a teljes felépítése 15–34 ms, a kar mozgatásakor 4–17 ms, mert olyankor a ház és a feliratok nem készülnek újra (`again` a `build`-ben). A szekrényrajzon ebből álló kép lesz, ott a méret nem számít.

Ez volt a kiindulás. A 6. feladat után, 2026-12-22-én, ugyanazon a gépen, ugyanekkora lakással (a kép képpontra ugyanaz):

| Programidő, medián | Teljes sebesség | Négyszer lassított processzor |
| --- | --- | --- |
| Szerelvény mozgatása, egy képkocka | 0,6 ms | 2,6 ms |
| Szerelvény húzása tollal, a hely kiszámításával és a méretfelirattal együtt (7. feladat, 2026-12-23) | 0,6 ms | 3,2 ms |
| Közös ajtó húzása tollal, a hely kiszámításával és a méretfelirattal együtt (8. feladat, 2026-12-23) | 2,9 ms | 12,6 ms |
| Közös ajtó mozgatása | 2,0 ms | 10,4 ms |
| Külső fal mozgatása | 2,5 ms | 10,3 ms |
| Közös fal, három szobával együtt | 2,4 ms | 11,9 ms |
| Cső az aljzatban, falban (48 csöves lakásnál) | 0,9–1,0 ms | 3,4–4,2 ms |
| Röntgennel (2026-12-23): szerelvény / ajtó / közös fal mozgatása | 1,1 / 2,2 / 2,9 ms | 4,3 / 9,1 / 13,9 ms |
| Elengedés, a teljes kép elkészültéig | 41 ms | 81 ms |

Így működik: `Home3D.move` → `ET.home3dMove` (új modell) → `ET.home3dChange` (mi más) → csak az készül újra, ami más. Ami csak arrébb került, annak a kész háromszögei eltolva rajzolódnak. Falnál és nyílásnál a falak rácsa egészben készül újra (225 cella, 1 ms alatt); a szerelvények, a többi nyílás és ajtónál az árnyék nem. A leírás a `js/home3d.js` fejlécében van. Valódi iPaden a `?meres` címmel megnyitott program írja ki a képkockaszámot és a programidőt.

Célértékek:

- Húzás közben a program saját munkája képkockánként legfeljebb 8 ms, négyszer lassított processzoron 16 ms.
- Elengedés után az új, teljes kép 150 ms-on belül megvan.
- Az egész lakás legfeljebb 200 000 háromszög. Egy szerelvény közelről legfeljebb 3 000; ha a képen 40 képpontnál kisebb, az egyszerű változata látszik.
- Vászon legfeljebb kétszeres képpontsűrűséggel.

Szabályok:

- Csak változáskor rajzolj. Álló képnél nincs futó `requestAnimationFrame`, különben meríti az akkumulátort.
- Ami mozog, az külön tárolóba (buffer) kerül, az álló rész érintetlen marad.
- Azonos elemekből (például 40 dugalj) a háromszögek egyszer készüljenek el.
- WebGL 1-gyel működjön. Bővítmény csak akkor használható, ha nélküle is jó a kép.
- Képkockánként ne hozz létre új tömböt vagy WebGL-tárolót.
- A fejlesztői gépen szoftver rajzol, ezért a képkockaszám ott semmit nem bizonyít. A programidőt mérd (`performance.now`), a valódi sebességet a felhasználó iPadje mutatja.

## 6. Mikor van kész: kötelező képes ellenőrzés

Egy látható 3D elem csak akkor kész, ha a képét összevetetted a felhasználó fotójával, és kijavítottad az eltéréseket.

1. Állítsd be a 3D-t a fotó nézőpontjába, és készíts róla képet kétszeres sűrűséggel.
2. Tedd egymás mellé a fotót és a képet, azonos magasságra méretezve, egy PNG-be.
3. **Nyisd meg, és nézd meg.** Töltsd ki pontonként, egy-egy mondattal: teljes arány; lépcsők, ferde részek helye; sarkok, élek; nyílások, mélységük; mozgó rész alakja, állása; csavarok, fémek; színek, világosság; feliratok helye, mérete; árnyékok.
4. Minden eltérést javíts ki, vagy írd le, miért marad. A gyártói név hiánya nem eltérés.
5. Ismételd, legfeljebb háromszor. Ha utána is látszik eltérés, ne nevezd késznek: írd le, mi az.
6. Nézd meg kicsiben is (telefonon, 390 képpont szélesen), és sötét módban.
7. A végső páros kép helye: `/mnt/project-files/kepek/3d-ellenorzes/<elem>.png`.

A vezénylő is megnyitja a páros képet. „A teszt sikeres” nem elég, mert a teszt nem látja, ha valami csúnya.

Amihez nem tartozhat fotó (fal, padló, méretvonal), ahhoz a jóváhagyott látványterv a mérce, vagy a felhasználó véleménye a próbaverzióról.

## 7. Tilos

- külső 3D könyvtár, letöltött modell, letöltött textúra
- gyártói név, logó, termékfotó a rajzon vagy a programban
- fotó nélkül kitalált termékforma
- elem elrejtése azért, mert hibás helyen van
- mértani szabály megírása másodszor, csak a 3D kedvéért
- a teljes lakás újraszámolása húzás közben
- folyamatosan futó rajzolás
- új WebGL-környezet nyitása elemenként
- a szekrény 3D rajzának megváltozása lakástervezős feladatban, és fordítva
- általános CSS-osztálynév: a `.turn` egyszer már elrontotta a főkapcsoló rajzát. A lakás 3D stílusai `h3-` kezdetűek

## 8. Karbantartás

Ha egy feladat új építőelemet, anyagot vagy mért sebességet hoz, ugyanabban a feladatban írd be ide. Ha minden 3D-s munkára érvényes szabály változik, a `3D-KIVONAT.md`-t is igazítsd; az maradjon egyoldalas. Ha egy szabály és a kód ellentmond, ne válassz magadtól: jelezd a vezénylőnek.
