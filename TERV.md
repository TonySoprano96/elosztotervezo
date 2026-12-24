# Terv: lakástervező

Állapot: a felhasználó az 1. szakaszt (1–8. feladat) elindította, 2026-12-22. A 2. szakasz (9–13. feladat) is elindult, 2026-12-22, a felhasználó kérésére.

Cél: a felhasználó a helyszínen lemért lakásból alaprajzot és 3D nézetet kap, bejelöli az elosztót, a szerelvényeket és a csövek útját, a program pedig kiszámolja, mennyi gégecső és vezeték kell, és ezt összeköti az elosztó köreivel.
Teszt: `for f in tests/*.test.js; do node "$f" || exit 1; done`

A bekötés kész terve és a korábban jóváhagyott számpéldák: `TERV-bekotes.md`.

## Mikor sikeres

1. Egy szoba telefonon, a méretek bediktálásával rajzzá alakul, és a program jelzi, ha a mért falak nem zárnak össze.
2. A teljes lakás ajtókkal, ablakokkal 3D-ben forgatható.
3. Minden dugalj, kapcsoló, lámpahely és egyéb kiállás a helyére tehető, és körhöz rendelhető.
4. A csövek falban, aljzatban és födémben is vezethetők, egy útvonalon belül váltva is.
5. A gégecső és a vezeték mennyisége egyezik a kézzel kiszámolt, jóváhagyott példákkal, és bekerül az anyagjegyzékbe.
6. A kör kábelhossza a valós útvonalból jön, így a feszültségesés ellenőrzése is ebből számol.
7. Mindez térerő nélkül is működik, és a régi tervek változatlanul megnyílnak.

## A felhasználó döntései (2026-12-22)

- A lakástervező ebbe a programba kerül, nem külön alkalmazásba.
- A csövek falban, aljzatban és födémben is mehetnek, mindhárom kell. Általában falban és aljzatban mennek.
- A ráhagyás 20%.
- A dugaljakat, a csöveket és az elosztót kézzel rajzolja be oda, ahová akarja. A program magától semmit nem helyez el és nem vezet útvonalat; az alapérték csak a magasságot tölti ki, és átírható.
- A Lakás fül kinézete a jóváhagyott látványterv szerinti: `docs/lakas-ful-latvanyterv.png`.

### A tervezés négy lépése (2026-12-23, a felhasználó döntése)
- Sorrend: kiállások és körök → csövezés (itt nem kérdez vezetéket) → vezetékezés (javaslat minden csőbe egyszerre, ő javít) → szekrény. Egyik lépés sem zárja el a másikat.
- A szekrény a lakás köreiből áll össze, gombnyomásra: a program kismegszakítókra és FI-kre tesz javaslatot, ő átnézi, és csak jóváhagyás után kerül be. Vezetéket nem köt.
- Hány kör lehet egy FI alatt, és mi kerül mindig külön FI-re: tőle kérdezi (Beállítások: `rules.maxPerFi`, `rules.fiSet`, `rules.fiOwn`). Kód: `js/home-plan.js`, `js/home-plan-ui.js`.
- Szobánként egy világítási és egy dugaljkör, a nagyobb fogyasztók (tűzhely, bojler, klíma) külön kört kapnak (jóváhagyva, 2026-12-23). Feltételezés: alapból minden kör FI alá kerül.
- Az egész lakás egyszerre (a felhasználó kérése, 2026-12-23: egyenként túl sok idő): az első három lépés egy gombnyomásra, `ET.autoHome` (`js/home-auto.js`). A meg nem adott csőméret a legkisebb, amelyikben a vezetékek elférnek. Kézi csőhöz, megadott körhöz, mérethez nem nyúl.
- Feltételezés: a közös gerinc legfeljebb 32-es, ami abba nem fér, új gerincet kap; kapcsoló és lámpa csövében az erek száma a K5 táblázat szerint. A nyomvonal távolságai egy helyen: `ET.ROUTE` (`js/home-data.js`).
- Nyomvonal-ajánlások (2026-12-23, a kutatásból; a felhasználó még nem hagyta jóvá): csak jelzés, `js/home-route.js`, határok: Beállítások `rules.tip…`. Az érvényes MSZ szövegét nem láttuk. A program nem tudja, melyik fal teherhordó.

## Feltételezések

Ezek a terv készítőjének javaslatai. A terv jóváhagyásával érvényesek, amíg a felhasználó mást nem mond.

- A jelölés alaprajzon és falnézeten történik, a 3D nézet ebből épül, és csak megmutatja az eredményt. Telefonon 3D-ben nehéz pontosan jelölni.
- A 20% a gégecsőre és a vezetékre is vonatkozik. A dobozonkénti és a szekrénynél hagyott külön vezetékráhagyás alapból 0, de beállítható.
- Egy lakás egy szint és egy elosztószekrény. Az adatmodellben a szobáknak már van szintje, hogy az emelet később hozzáadható legyen.
- A falak derékszögben találkoznak; L alakú és beugrós szoba is lehet. Ferde fal és tetőtér most nincs.
- A diktálás a telefon billentyűzetének mikrofonjával megy, egy szövegmezőbe. Így nem kell fizetős szolgáltatás. A szöveget a program saját szabályai értelmezik, térerő nélkül is.
- A lézeres mérő nem csatlakozik közvetlenül a programhoz.

## Kérdések, amelyekre a számolás előtt válasz kell

Az 1. szakaszt egyik sem akadályozza. Az „Előtte” oszlop mutatja, melyik feladatig kell a válasz.

| # | Kérdés | Javaslat | Előtte |
| --- | --- | --- | --- |
| K1 | A gégecsőbe egyerű vezetéket húzol, vagy kábelt (például NYM-J)? Melyik típust? | Körönként választható legyen, új körnél az, amit többször használsz | 14. |
| K2 | Milyen magasra teszed a szerelvényeket a kész padlótól, a közepükig mérve? | Dugalj 30 cm, konyhapult fölött 110 cm, kapcsoló 110 cm, elosztó közepe 150 cm | 9. |
| K3 | Milyen mélyen megy a cső az aljzatban és a födémben? | Aljzatban 5 cm-rel a kész padló alatt (2026-12-24-ig 8 cm volt), födémben 5 cm-rel a mennyezet fölött | 11. |
| K4 | Melyik csőméreteket használod, és melyikbe mennyi vezeték fér? | A csőméretet te választod szakaszonként. Telítettséget csak a te táblázatod alapján jelez a program | 14. |
| K5 | Hány vezeték megy a kapcsolókhoz és a lámpákhoz? | Lásd a „Vezetékek száma” táblázatot | 14. |
| K6 | A feszültségeséshez a 20%-kal növelt hosszal számoljunk? | Igen, ez a biztonságosabb | 17. |

K2 és K3: a felhasználó 2026-12-22-én jóváhagyta a javasolt értékeket (`js/home-data.js`), tervenként átírhatók. A képernyőn a „javaslat” szó „alapérték”-re cserélendő (12/b).

Fali cső alapmagassága: 30 cm-rel a kész mennyezet alatt (a felhasználó döntése, 2026-12-24; előtte 40 cm), csövenként átírható. K1 eldőlt (2026-12-22): a csőbe mindig egyerű vezeték megy, kábel nem.

### Vezetékek száma (K5; az egypólusú kapcsoló 2 erét a felhasználó megerősítette, a többit az ő kérésére leírásokkal egyeztettük, 2026-12-23)

A kapcsolókhoz menő föld nincs benne. Váltókapcsolás két kötődoboz között: a gerincen futó váltószálakat a program még nem számolja (14. feladat).

| Hová megy | Vezetékek | Darab |
| --- | --- | --- |
| Dugalj, egyfázisú kiállás | L, N, PE | 3 |
| Háromfázisú kiállás | L1, L2, L3, N, PE | 5 |
| Egypólusú kapcsoló | L, kapcsolt | 2 |
| Csillárkapcsoló | L, 2 kapcsolt | 3 |
| Váltókapcsoló (alternatív) | L vagy kapcsolt, 2 váltó | 3 |
| Keresztkapcsoló | 2 bejövő és 2 kimenő váltó | 4 |
| Lámpa | kapcsolt, N, PE | 3 |
| Lámpa két áramkörrel (csillár) | 2 kapcsolt, N, PE | 4 |

A darabszám minden csőszakaszon átírható.

## Alapelvek

- Elsősorban telefonon használják: minden művelet menjen ujjal, 390 képpont széles képernyőn. Gépen egérrel is.
- Nincs külső függőség, nincs fordítási lépés, nincs szerver és nincs hálózati hívás.
- Minden módosítás visszavonható, és a tervvel együtt mentődik.
- Nem talál ki adatot: amit a diktálásból nem ért biztosan, azt megjelöli és rákérdez.
- Szakmai érték, táblázat vagy határérték csak a felhasználó jóváhagyásával írható be. Mind egy helyen van, forrással: „felhasználó, dátum”.
- A mostani funkciók nem változnak. Lakás nélküli tervnél az anyagjegyzék, az ellenőrzés és a nyomtatás ugyanaz marad, mint előtte.
- A felület magyar, a villanyszerelő szavaival, nem programozói nyelven.

## Ami most nem készül

- automatikus csőtervezés az egész lakásra, falhorony számítása
- fürdőszobai védőtávolságok és szerelési zónák ellenőrzése (ezt a program ki is írja)
- berendezés, burkolat, fénykép vagy szkennelés beolvasása
- több szint, több elosztó, ferde fal
- fiók, felhő, közös szerkesztés

## Felépítés és adatok

| Fájl | Mi kerül bele |
| --- | --- |
| `js/home-data.js` | szerelvénylista, alapértékek, a felhasználó szakmai értékei |
| `js/home.js` | számítások képernyő nélkül: mértan, diktálás értelmezése, útvonal, mennyiségek |
| `js/home-ui.js` | a „Lakás” fül: alaprajz, falnézet, szerkesztők |
| `js/home3d.js` | a lakás 3D nézete |
| `tests/home.test.js` | a számítások tesztjei |
| `tests/home-screen.test.js` | képernyőtesztek, a `tests/screen.test.js` mintájára, ugyanazokkal a méretekkel |

- A lakás a terven belül, a `p.home` mezőben van. Ha nincs ilyen mező, a program nem hoz létre magától. A `p.v` marad 3; az `ET.normalize` megőrzi és kijavítja a `p.home` tartalmát.
- Minden méret egész milliméterben tárolódik. A képernyőn méter vagy centiméter látszik, tizedesvesszővel.
- A magasság a kész padlótól, a helyzet a fal bal sarkától a szerelvény közepéig értendő, a szobából a falra nézve.
- Amit ki lehet számolni (fal helye, csőhossz, mennyiség), az nem tárolódik.
- A módosítás a meglévő `commit` / `commitOp` úton megy, hogy a mentés és a visszavonás magától működjön.
- Új fájl felvételekor ugyanabban a feladatban frissüljön az `index.html` és az `sw.js` `FILES` listája, különben térerő nélkül hiányozna.
- A meglévő fájlokban csak a bekötéshez szükséges módosítás legyen.

## Feladatok

### 1. szakasz: szobák, alaprajz, 3D

- [x] 1. A lakás adatmodellje és a „Lakás” fül üres állapottal
  - Szobák: név, belmagasság, falhosszak sorban, sarkok iránya, szint. Nyílások: ajtó, ablak, átjáró
  - Kész, ha: a fül 390 képpont szélesen is elfér a többi mellett; egy lakást tartalmazó terv mentés, fájlba mentés, újranyitás és másolás után is ugyanaz; hibás vagy hiányos `p.home` nem akadályozza meg a terv megnyitását; mindkét sablonnál az `ET.analyze` és az `ET.bom` eredménye megegyezik a mostanival
- [x] 2. Szoba mértana: téglalap és derékszögű sokszög
  - Kész, ha: a 4,00 × 3,00 m-es szoba területe 12,00 m²; az 5,00 – 3,00 – 2,00 – 1,50 – 3,00 – 4,50 m falú L alakú szobáé 19,50 m²; ha a falak nem zárnak össze, a program megadja, melyik irányban hány centi az eltérés; önmagát metsző alakzatot érthető üzenettel elutasít
- [x] 3. Szoba felvétele kézzel és alaprajz
  - Téglalapnál hossz, szélesség, magasság; más alaknál falanként hossz és „jobbra / balra fordul”
  - Kész, ha: telefonon felvehető, átírható, másolható és törölhető mindkét fajta szoba; a rajzon ott vannak a méretek; a záró hibánál a felhasználó dönt, melyik falat javítja, magától semmi nem változik; az alaprajz két ujjal nagyítható és mozgatható
- [x] 4. Diktált szöveg értelmezése, képernyő nélkül
  - Példa: „Nappali, öt méter húsz szer négy tíz, belmagasság kettő hetven. Ajtó az első falon, a bal saroktól nyolcvan centire, kilencven széles.”
  - Kész, ha: érti a számokat számjeggyel és betűvel, méterben és centiben, a „szor/szer/szorozva/x” alakot, több szobát egymás után, ajtót, ablakot, átjárót; legalább 40 különböző mondat van tesztként; kétértelmű vagy nem értett résznél nem tippel, hanem visszaadja a szövegrészt; hihetetlen méretnél (például 52 m-es fal) rákérdez
- [x] 5. Diktálás a képernyőn
  - Kész, ha: a szövegmezőbe bediktált vagy beírt szövegből előnézet készül a szobákkal és méretekkel; a kérdéses adat kiemelve, egy koppintással javítható; a tervbe csak a „Rendben” után kerül; a szöveg hiba esetén sem vész el; hálózat nélkül is működik
  - A felhasználó 3–5 valódi, bediktált mondata tesztként bekerül, ha addig megadja. Ha nem, a feladat elkészülhet, de a zárójelentésben szerepeljen
- [x] 6. Ajtó, ablak, átjáró
  - Ajtó: helye a falon, szélesség, magasság, nyitásirány. Ablaknál parapetmagasság is
  - Kész, ha: falra koppintva felvehető, ujjal arrébb húzható, számmal is átírható; két nyílás nem lóghat egymásba és a falról sem lóghat le; az alaprajzon az ajtó nyitása is látszik
- [x] 7. Szobák egymáshoz illesztése
  - A közös ajtó a két szobát összeköti: a két oldalon mért helyéből és a falvastagságból adódik a szobák egymáshoz képesti helye. Közös ajtó nélkül kézzel is falhoz igazítható
  - Kész, ha: egy négyszobás, kézzel kiszámolt mintalakás minden sarka a helyére kerül; ha két szoba egymásba lóg, vagy a körbeért ajtók nem adnak ki közös helyet, a program jelzi és megadja az eltérést; a közös ajtó csak egyszer számít
- [x] 8. 3D nézet a lakásról
  - Kész, ha: ujjal forgatható és nagyítható; a falak, ajtók és ablakok az alaprajz szerinti helyen vannak; a néző felőli falak nem takarják el a belsőt; a kiválasztott szoba külön is nézhető; csak változáskor rajzol; WebGL nélkül érthető üzenet jön; a készülékek 3D rajza a szekrényben nem változik

- [x] 8/b. A Lakás fül új felülete a jóváhagyott látványterv szerint (`docs/lakas-ful-latvanyterv.png`)
  - Kész, ha: felül Alaprajz / 3D / Szobák váltó van; az alaprajz kitölti a helyet, valós falvastagsággal, a szobákon kívüli méretvonalakkal, hosszú magyarázó szöveg nélkül; a szoba és a nyílás adatai alulról nyíló, a rajzot szabadon hagyó lapon, soronként egy adattal szerkeszthetők, számozott falakkal; a Szobák lista összesítést és hiányzó adatot mutat; minden korábbi művelet megmarad
- [x] 8/c. Szobák, falak, nyílások rajzolása kézzel (a felhasználó kérése, 2026-12-22: „Én szeretnék kézzel berajzolni mindent”)
  - Eszközválasztó a rajz fölött: Kijelölés, Szoba, Falak, Ajtó, Ablak, Átjáró; ide kerülnek később a szerelvények, a cső és az elosztó
  - Kész, ha: ujjal kihúzva téglalap szoba, sarokról sarokra koppintva bármilyen derékszögű szoba rajzolható oda, ahová a felhasználó akarja; rajzolás közben látszik a méret, utána számmal pontosítható; a szoba ott marad, ahová rajzolták, és arrébb húzható; meglévő falhoz igazodik; a fal ujjal eltolható; ajtó és ablak az eszközzel a falra tehető; minden lépés visszavonható
  - A diktálás mellette megmarad

**Megálló: a felhasználó telefonon kipróbálja, a 2. szakasz az ő jelzésére indul.**

### 2. szakasz: szerelvények és nyomvonalak

- [x] 9. Szerelvények és az elosztó elhelyezése (előtte: K2)
  - Dugalj (1–5-ös sorolva), kapcsolók a K5 táblázat szerint, lámpahely falon és mennyezeten, egyfázisú és háromfázisú kiállás, kötődoboz, elosztószekrény, egyéb saját névvel
  - Kész, ha: alaprajzon falra vagy mennyezetre koppintva letehető, az alapmagassággal; a helye és magassága számmal is átírható; ujjal húzható; elosztóból csak egy lehet; nyílásba tett szerelvényt jelez
- [x] 11. Nyomvonal adatmodellje és hossza (előtte: K3)
  - Csőszakasz két pont között, töréspontokkal, felület szerint: fal, aljzat, födém. Szerelvény, doboz és elosztó a csomópont; csőből csak csomópontban lehet elágazni
  - Kész, ha: a „Számpéldák” 1–4. nyers hosszai kijönnek; egy szakasz a felületek között is válthat, a függőleges részekkel együtt; nincs lebegő vagy nulla hosszú szakasz; szerelvény mozgatásakor a cső vége követi, törlésekor a program megmondja, mely szakaszok szűnnek meg
- [x] 12. Nyomvonal rajzolása
  - Kézi rajzolás: a felhasználó választja a felületet (fal, aljzat, födém), és pontról pontra ő rajzolja a csövet oda, ahová akarja; a pontok utólag ujjal húzhatók, törölhetők, beszúrhatók. A függőleges fel- és leállás a felületváltásból adódik. Automatikus útvonal nincs
  - Kész, ha: telefonon, tetszőleges töréspontokkal berajzolható egy cső a dugaljtól az elosztóig; a pont a közeli szerelvényhez, falhoz és derékszöghöz igazodik, de ez kikapcsolható; sorban több szerelvény is felfűzhető; a három felület színben és vonalfajtában is eltér, fekete-fehérben is megkülönböztethető; felületenként ki-be kapcsolható; nyíláson átmenő fali csövet jelez
- [x] 13/b. Csövek a fal mentén, 90 fokban (Szilveszter, 2026-12-23: „össze-vissza átlósan húzza be a nyomvonalat, nem szépen a fal mentén”)
  - Kész, ha: két pont között a fali cső a falakon körbe, vízszintesen és függőlegesen megy; a födémben a falakkal párhuzamosan, 90 fokos töréssel; az aljzatban csövenként választható: 90 fok vagy egyenes (átlós is); a pontokat ő rakja; a régi átlós cső magától nem változik, egy gombbal 90 fokba igazítható
- [x] 13/c. Lerakott elem újra megfogható (Szilveszter: „ha lerakok egy elemet, nem tudom azt még egyszer megfogni”; „Amit mozgatni lehet, azt lehessen is mozgatni”)
  - Kész, ha: a Falak és a Cső kivételével bármelyik rajzoló eszköznél a meglévő szerelvényen vagy nyíláson kezdett húzás azt mozgatja, a koppintás megnyitja; a most lerakott elem rögtön húzható; a cső és pontjai is mozgathatók
- [x] 13/d. Válaszfal a házon belül (Szilveszter jóváhagyta, 2026-12-23: „Így jó lesz, szerintem”)
  - Kész, ha: a külső körvonalon belül húzott fal, ha a két vége meglévő falhoz ér, kettéosztja a szobát, plusz fal nélkül; a két terület és a válaszfal helyes; a benne lévő nyílás, szerelvény és cső a jó szobához kerül; „egymásba lóg” hiba nincs; egy lépésben visszavonható
- [x] 13/e. Végigpróbálás iPad-méretben, tollal, a talált hibák javítása
- [ ] 10. Falnézet (a 12. után, mert a felhasználó előbb a szerelvényeket és a nyomvonalat kérte)
  - Kész, ha: bármelyik fal szemből megnyitható, a nyílások és szerelvények mérethelyesen, a saroktól és padlótól mért méretekkel látszanak; itt is letehető és húzható szerelvény; a falak között lapozni lehet; az alaprajz és a falnézet mindig ugyanazt mutatja
- [x] 12/b. Nyomvonal 3D-ben, a fali cső 40 cm-rel a mennyezet alatt (a felhasználó iPades rajza, 2026-12-22)
  - Kész, ha: új fali cső a dugaljtól függőlegesen fel, a mennyezet alatt 40 cm-rel végig, majd le az elosztóba megy; a magasság rajzoláskor és utólag csövenként átírható; a meglévő csövek nem változnak; 3D-ben a falban, aljzatban és födémben futó cső is a számított helyén látszik, a felületek színe egyezik az alaprajzzal
- [x] 12/d. Csővastagság csövenként (a felhasználó kérése, 2026-12-22: „lehessen állítani, hogy milyen vastag cső, gégecső”)
  - Kész, ha: 16, 20, 25, 32 mm és saját méret választható rajzoláskor és utólag, csövenként; nincs alapméret (a felhasználó: „Nincs leggyakrabban, mindegyik fajtát, attól függ”): az első csőnél a program kérdezi, utána a legutóbbi marad beállítva; méret nélküli cső is megmaradhat, jelzéssel; a méret az alaprajzon és 3D-ben is leolvasható; a régi csövek változatlanok, méret nélkül nyílnak
- [x] 12/c. A cső húzás közben élőben követi a szerelvényt
  - Kész, ha: szerelvény, pont, fal és szoba húzásakor a hozzá tartozó csövek a rajzon folyamatosan követik, az elengedéskor kapott állapottal egyezően; a megszakított húzás nem módosít semmit; nagy lakásnál sem akad
- [x] 13. Körök hozzárendelése, körönkénti szín és kiemelés
  - Kész, ha: szerelvényhez a terv meglévő köre rendelhető, vagy innen új kör vehető fel; a kör törlésekor a szerelvény megmarad „nincs körhöz rendelve” jellel; egy kör kiválasztásakor az összes szerelvénye és csöve kiemelődik alaprajzon, falnézeten és 3D-ben; 3D-ben az aljzatban és födémben futó cső is látszik

- [x] 13/f. Vezetékek a csőben: darabszám és telítettség (Szilveszter, 2026-12-23)
  - A vezeték nem külön vonalként látszik, hanem feliratként a csövön, például „32-es, 12 vezeték”; koppintásra a részletek. Csövenként megadható darab és keresztmetszet; ha a cső körhöz van rendelve, a program javasol, ő átírhatja
  - Csőméretek: 16, 20, 25, 32, 40, 50 mm és saját. Telítettség az alábbi, tőle kapott táblázattal: az alsó értékig rendben, a kettő között „szoros”, a felső fölött „nem fér el”, és nagyobb csövet ajánl; vegyesen arányosan összeadva (25-ösben 6 db 1,5-ös és 4 db 2,5-ös kb. 96%, rendben). Csak szól, nem tilt
- [x] 13/g. Automatikus csövezés gombnyomásra (Szilveszter szabálya, 2026-12-23)
  - Az elosztótól szobánként egy gerinccső megy a szoba kötődobozáig, onnan ágaznak le a csövek a dugaljakhoz, kapcsolókhoz, kiállásokhoz. Egy szoba összes köre alapból egy közös gerinccsőben megy („egy csőbe lesz húzva. De ezt is lehessen változtatni”); ha nem fér el, a program szól
  - Feltételezés, általa még nem kifogásolt, átírható: a lámpa is a kötődobozból kap csövet; a doboz az ajtó közelében, 40 cm-rel a mennyezet alatt; a gerinc és a leágazás a falban
  - Kézi rajzolás mellett, nem helyette: csak gombra indul, a kézzel húzott csőhöz nem nyúl, egy lépésben visszavonható, utána szabadon szerkeszthető
- [x] 13/h. Csillagpontos automatikus csövezés és kapcsoló–lámpa párok (Szilveszter, 2026-12-24); a 13/g dobozos módja választható maradt; a nyomvonal szabályai a három rajza szerint (fal mentén, sarkon át; kapcsolónként egy cső a lámpától) a js/home-star.js fejlécében; a felújítási mód a fotói szerint és az alapterve (szobánként egy cső, egy kötődoboz, minden kapcsoló alá dugalj; ez az alap): js/home-ring.js, js/home-pair.js
  - „Minél kevesebb marás, minél kevesebb munka, ha kell faláttörés, átfúrás.” Az elosztóból körönként egy cső, körönként legfeljebb egy kötődoboz („ez teljesen jó”), de ne az egész házban
  - Három út: falban, aljzatban, födémben, mindegyik automatikusan is
  - Kapcsoló és lámpa közös betűt kap; egy betűhöz több kapcsoló és több lámpa is tartozhat („Ez a 3 kapcsoló, ez az 1 lámpa, vagy 2 lámpa, vagy 3 lámpa”)
  - Feltételezés, átírható: elosztó, kapcsoló, lámpa sorrend; doboz csak falban és csak ha legalább 3 m csövet spórol; az aljzatban az ajtókon át; a lámpa csöve ott is a födémben
- [x] 13/i. Reális nyomvonal (Szilveszter, 2026-12-24: „egyetlen egy gigacső megy be az elosztódobozba? … gondold át … realisztikusan”)
  - Falban 11 cső futott egy horonyban. Alapból ezért a lámpák köre a födémben, a dugaljaké az aljzatban megy (a mi döntésünk, a képre: „ez oké, de opcionális legyen teljes mértékben”): a két út külön választható, a program megjegyzi
  - Az aljzatban és a födémben a csövek közös sávban, a faltól 20 cm-re futnak (DIN 18015-3 ajánlás, `js/home-star.js` grid); idegen lámpa helyén nem mennek át
  - A rajzon az együtt futó csövek egymás mellett, darabszámmal (`js/home-lanes.js`)
- [x] 13/j. Beírt magasság átvétele a többi ugyanolyanra (Szilveszter, 2026-12-24: „ha megadok egy ablak magasságot … menjen át az összes többire … Meg a fal magasság … Meg az ajtó is”): `js/home-same.js`
  - Feltételezés: a külön átírt érték marad; a szélesség és az ajtó nyitása csak oda megy, ahol hiányzik; a vízszintes hely soha

Csőtelítettség, vezeték darab (forrás: Szilveszter, 2026-12-23; jelzés és vegyes számítás jóváhagyva: „Igen, ez így jó lesz”):

| Gégecső (belső Ø) | 1,5 mm² | 2,5 mm² | 4 mm² | 6 mm² | 10 mm² | 16 mm² |
| --- | --- | --- | --- | --- | --- | --- |
| 16 (10,7) | 4–5 | 3 | 3 | 2 | 1 | – |
| 20 (14,1) | 7–10 | 5–6 | 5 | 4 | 2 | 1 |
| 25 (18,3) | 13–17 | 8–11 | 8 | 7 | 3 | 2 |
| 32 (24,3) | 23–30 | 15–20 | 15 | 12 | 6 | 4 |
| 40 (31,2) | 38–49 | 25–33 | 25 | 21 | 11 | 7 |
| 50 (39,6) | 61–80 | 41–54 | 41 | 33 | 18 | 12 |

**Megálló: a felhasználó kipróbálja, és jóváhagyja a számpéldákat. A 3. szakasz enélkül nem indulhat.**

### 3. szakasz: mennyiségek és összekötés az elosztóval

- [ ] 14. Mi megy a csőben (előtte: K1, K4, K5)
  - A program az elosztótól minden szerelvényig végigköveti az utat, és szakaszonként összegyűjti, melyik kör hány vezetéke vagy kábele megy benne. Közös szakaszon egy kör betápja egyszer számít
  - Kész, ha: a K5 táblázat minden sora tesztelve van; két kör közös csövében mindkettő vezetékei benne vannak; a szakasz darabszáma átírható, és az átírt érték jelölve van; az elosztótól el nem érhető szerelvényt jelez; körbeérő nyomvonalnál a rövidebb utat veszi, és nem számol duplán
> Állás, 2026-12-23: a 15–17. feladat alapja kész Szilveszter szabályai szerint (szakaszonkénti cső és vezeték, anyagjegyzék, kör hossza: `js/home-measure.js`), és új kérésére a kötődoboz bekötése (`js/home-box.js`). Hátra: a kapcsolt és játszószálak számítása (14.), a dobozonkénti ráhagyás, a cső nélküli kábel.

- [ ] 15. Gégecső és vezeték mennyisége
  - Mennyiség = nyers hossz × (1 + ráhagyás), vezetéknél plusz a dobozonkénti és szekrénynél hagyott hossz. A ráhagyás alapból 20%, a másik kettő 0. Kerekítés csak a végén, tételenként, felfelé egész méterre
  - Kész, ha: a „Számpéldák” mind kijön; gégecső méretenként, egyerű vezeték keresztmetszet és szerep (fázis, nulla, védőföld, kapcsolt) szerint, kábel típus szerint összesítve; cső nélküli kábel is választható; a ráhagyás átírása azonnal látszik
- [ ] 16. Anyagjegyzék és árak
  - Kész, ha: a gégecső, vezeték, doboz és szerelvény külön „Lakás” csoportban szerepel, saját árral és cikkszámmal, az Excel exportban és a végösszegben is; semmi nem számolódik duplán az elosztó tételeivel; a 0 mennyiség nem jelenik meg
- [ ] 17. Kör kábelhossza a nyomvonalból (előtte: K6)
  - A feszültségeséshez a kör elosztótól legtávolabbi pontjáig vezető út számít, nem az összes elágazás összege
  - Kész, ha: a „Számpéldák” 4. sora kijön; a körnél látszik, hogy a hossz a nyomvonalból jön vagy kézi; a kézzel beírt hosszt a program nem írja felül, csak felajánlja a cserét; nyomvonal módosításakor a hossz és az ellenőrzés is frissül
- [ ] 18. Ellenőrzés a „Lakás” részhez
  - Kész, ha: jelzi a körhöz nem rendelt, a be nem kötött és a nyílásba tett szerelvényt, valamint a szerelvény nélküli kört; a jelzésre koppintva a rajzon oda ugrik; kiírja, hogy a fürdőszobai védőtávolságot nem vizsgálja; csőtelítettséget csak a felhasználó táblázata alapján jelez
- [ ] 19. Nyomtatás
  - Kész, ha: a dokumentációba kapcsolhatóan bekerül az alaprajz a nyomvonalakkal, a jelmagyarázat, a szerelvényes falak nézete és a „Lakás” anyaglista; A4-en olvasható, fekete-fehérben is érthető; lakás nélkül a dokumentáció változatlan
- [ ] 20. Végső ellenőrzés
  - Kész, ha: az összes teszt sikeres; a teljes folyamat (diktálás, illesztés, szerelvények, nyomvonal, körök, mennyiség, mentés, újranyitás, nyomtatás) telefon- és táblagépméretben végigmegy; egy 8 szobás, 80 szerelvényes lakásnál sem akad a húzás; hálózat nélkül elindul; az `sw.js` `VERSION` értéke és a README frissült

## Számpéldák (a felhasználó jóváhagyására várnak)

Kézzel számolva. Alapok: belmagasság 2,70 m; elosztó közepe 1,50 m; dugalj 0,30 m; cső az aljzatban 0,08 m mélyen, a födémben 0,05 m-rel a mennyezet fölött; ráhagyás 20%, más ráhagyás nincs; egyerű vezeték.

| # | Mit | Nyers hossz | 20%-kal |
| --- | --- | --- | --- |
| 1 | Elosztó → dugalj aljzaton át, köztük 4,00 m | 1,50 + 0,08 + 4,00 + 0,08 + 0,30 = 5,96 m | 7,152 m |
| 2 | Elosztó → mennyezeti lámpa födémen át, köztük 3,00 m | 1,20 + 0,05 + 3,00 + 0,05 = 4,30 m | 5,16 m |
| 3 | Dugalj → szomszéd dugalj falban, azonos magasságban, 2,00 m | 2,00 m | 2,40 m |
| 4 | Egy kör: az 1. dugaljtól két ág indul, egy 2,00 m-es és egy 1,50 m-es | összesen 9,46 m, a legtávolabbi pontig 7,96 m | összesen 11,352 m, a legtávolabbi pontig 9,552 m |

A 4. példa anyaga: 12 m gégecső, valamint 12 m fázis-, 12 m nulla- és 12 m védőföldvezeték. A feszültségeséshez 9,552 m számít: 2 kW, 2,5 mm² esetén 0,65%.

## A Ralph-ciklus szabályai

- Ág: `ralph/lakastervezo`. A fő ágra semmi nem kerül a felhasználó jóváhagyása nélkül.
- Egy indítás egy szakasz: 1. szakasz legfeljebb 10, a 2. legfeljebb 7, a 3. legfeljebb 9 kör. A megállónál akkor is meg kell állni, ha maradt kör.
- Ha egy kérdésre (K1–K6) nincs válasz, az érintett feladat előtt meg kell állni. Értéket kitalálni tilos.
- Fejlesztés közben elég az érintett teszteket futtatni, a feladat végén kell a teljes. A képernyőtesztek részekre bonthatók (`--resz=1/6`).
- A képernyőt érintő feladat csak akkor kész, ha a telefonméretű képernyőképet a vezénylő meg is nézte: semmi nem lóg ki, nem takar, és ujjal eltalálható.
- A megállónál a felhasználó próbaverziót kap, és rövid listát arról, mit nézzen meg.

## Indító szöveg

> Indítsd el a friss-ralph skillt a TonySoprano96/elosztotervezo tárolón, a TERV.md alapján, az 1. szakasszal (1–8. feladat), legfeljebb 10 körben. Az ág: ralph/lakastervezo, a TERV.md-t tartalmazó claude/project-thread-xwj6kz ágból indítva.
>
> Olvasd el a TERV.md-t, a TERV-bekotes.md-t és a NAPLO.md-t. A célok, a döntések és az alapelvek minden feladatra érvényesek. Feladatonként új alügynök dolgozzon, egyszerre csak egy. Kész az, amit a teszt és a telefonméretű képernyőkép is igazol.
>
> Szakmai értéket ne találj ki. Ha hiányzik, állj meg, és kérdezz. A meglévő funkciók és a régi tervek nem romolhatnak el. A 8. feladat után állj meg, adj próbaverziót, és írd le röviden, mit nézzek meg. A fő ágra ne ments.
