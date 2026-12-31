# Kivitelezésoptimalizálás – fejlesztési próba

Alap: `ralph/teljes-lanc` v57, 7eb48fdcad80519a0a63269d759cf501f1d2cf32.
A main (52ef3737f855d7529d9769416c5e431cc70052f9) és a feature-3d-villamos-bim (dc47427f97f93ff50343e49bef0bf5165c75e0cb) nem módosul.

## Ágaudit
- main: korábbi kézi és automatikus csőtervezés, áramkörök, rajz/BOM alap; nincs ET.autoHome teljes lakásmotor.
- feature-3d-villamos-bim: kísérleti külön érkövetés (home-wire-trace-experiment), kézi kötődoboz és 3D szerkesztés; 54 saját commit; a kötődobozmodell más érkulcsokat használ, ezért közvetlen összeolvasztása adatvesztést okozhat.
- ralph/teljes-lanc: 103 saját commit, home-auto, home-star, home-ring, home-circuit, home-wire, home-box, home-pull, home-measure, home-bom, home3d modulok. A meglévő modell az alap; nem másoljuk rá a régebbi kísérleti modult.
- További létező v58 ág: feature/wirelumo-routing-v58, d133028; külön kutatási ág, nem egyesítve. Következő lépésként az explicit érkövetési és kötésbiztonsági megoldásainak célzott integrációja javasolt.

## Használat
Lakás / Egész lakás elkészítése / Kivitelezésoptimalizálás (próba) kapcsoló. Az előnézet 4 meglévő útkereső-változatot értékel, kizárja az ismert hibákat. A Megrajzolás csak jóváhagyásra, a meglévő commitOp úton változtatja meg a tervet. Normál mód változatlan; optimalizált módban a meglévő cső, hely, áramkör és kézi kötés megmarad, nincs automatikus újrahúzás.
A próba HTML-t a tools/build-routing-preview.py készíti. Külön helyi böngészőtároló, alaprajz előkészítve, nincs service worker.

## Pontozás
M=egyedi fal- és mennyezeti horonyhossz, D=kötődobozok, K=a dobozok kötési csoportjai, P=geometriailag egybeeső csövek többlethossza, V=érhossz, Cs=csőhossz. Az alapváltozat értékei a normalizálók; nulla esetén 1.
C=1M+1D+0.95K+1P+0.65V+0.8Cs. A súlyok nem megtakarítási garanciák. Nem globális optimum; a 4 jelöltből választ. A horony szélességét és mélységét, a födém marhatóságát, a kötések teljes szerelvényoldali költségét és a fizikailag szükséges párhuzamos csövezés megkülönböztetését még nem modellezi.

## Villamos státusz
Geometriai nyomvonal, nyílások, tiltott zónák, meglévő csőkitöltési táblázat, érjelölés, áramkör-elkülönítés, meglévő áramterhelési táblázat és beállított feszültségesési határok ellenőrzése. A gyártói méret és szigetelés, a tényleges csoportosítási és hőmérsékleti tényező, doboztérfogat, hajlítás és behúzhatóság, hurokimpedancia és védelmi megfelelőség nincs igazolva. A mentett terv routingReview=pending jelzést kap, az Ellenőrzés lapon is megjelenik. A több áramkör közös védőcsöve nem automatikus kivitelezési engedély.
Források: IEC 60364-5-52 (521.6, 521.8; érvényes nemzeti kiadás ellenőrizendő), https://www.electrical-installation.org/enwiki/General_method_for_cable_sizing (csoportosítási korrekció). A szabvány teljes magyar szövege nem állt rendelkezésre.

## Tesztek
`node tests/routing-optimization.test.js`: 17/18, a 10. szándékosan piros, amíg a gyártói/villamos adatok hiányoznak. Az 5. és 9. teszt külön kötődobozos referencián fut; 7. külön váltó-kereszt-váltó alaprajzzal. A 13. összehasonlítja a 3D és a fizikai csőhosszakat, nem vizuális böngészős teszt.
`node tests/core.test.js`: 150; `node tests/home.test.js`: 283 meglévő teszt sikeres. A böngészős teszt nem futott le: hiányzó Chromium bináris; a telepítés hálózati 403 hibával meghiúsult. HTML egybefűzve és a JavaScript szintaxisa ellenőrizve, de UI és 3D vizuális működés nincs igazolva.
Nincs élesítés, nincs main merge. A próba nem kész kivitelezési terv.

## v2 – felső nyomvonal, helyiségenkénti áramkörök
- Optimalizálási módban a fali gerinc alapértéke 50 cm a mennyezettől; 40/50/60 cm választás újrarajzolás előtt. A nyílásnál helyi, kizárólag felfelé történő kerülő megengedett; aljzatbeli cső és dugaljmagasságú vízszintes felfűzés tiltott. A kapcsoló és a dugalj közötti függőleges közös szakasz megmarad.
- Külön szobánként egy világítási és egy dugaljkör, ha van ilyen szerelvény; a külön kiállások egyedi körök. A lámpa szobájához tartozik a másik helyiségben lévő, párosított kapcsoló. Meglévő közös vagy hibás hozzárendelést nem ír át; az optimalizálás jelzi a konfliktust.
- Egyszerű kapcsoló–lámpa párnál a kapcsoló és a lámpa közti K/N/PE út kötelező, a jelöltek értékelésében is. Az áramkörök neve és sorszáma a megrajzolás előtti panelen látható.
- 17/18 eredeti elfogadási ellenőrzés, 4/4 új regresszió (40/50/60 cm geometria, korábbi hibás körhozzárendelés blokkolása). A 10. villamos ellenőrzés továbbra sem igazolt.
- A privát próba új, külön próbaházat nyit, az eredeti próbaház mentése változatlan. A korábban rajzolt csöveket az új magasság nem módosítja automatikusan.

## v3 – folytonos felső gerinc
- Új automatikus jelöltek: felső gerinc elágazási pontokkal vagy kevesebb dobozzal. Idegen áramkör miatt szerelvényhez le, majd újra fel menni tilos; saját kapcsolópár és azonos oszlopban való lefelé továbbvezetés megmaradhat.
- Egyszerű kapcsoló–lámpa pár esetén a K ér útja közvetlenül vagy a felső doboz tényleges átmenő/kötött erein követhető, a lámpa N és PE ereivel. A meglevő tervet nem írja át.
- Azonos próbaházon régi szerelvénylánc vs. v3: marás 114,65 → 120,65 m; cső 243,30 → 149,75 m; vezeték 1036,05 → 716,05 m; doboz 0 → 13; modellezett dobozkötési csoport 0 → 44. A korábbi nulla nem bizonyít fizikai kötésmentességet. A 10 dobozos, 35 kötési csoportos változat 168,65 m csövet igényel; a súlyozott optimum a 13 dobozos jelölt.
- 17/18 elfogadási és 5/5 további regresszió sikeres. A 10. továbbra is meghiúsul a gyártói/csoportosítási adatok hiányában. Az eredmény csak tervezési javaslat.

## v4 – közös fizikai főgerinc
- Új jelölt a felső falgráf valódi közös faéleiből. Egy csoport egy közös elosztói csövet használ az első valódi elágazásig; a 40/50 mm felső mérethatár a jelenlegi csőkitöltési táblázat alapján, nem gyártói vagy szabványi igazolás.
- A csőméret minden szakaszon az ottani erekből adódik; a kanyar nem kap dobozt. Rövid átfedés csak a súlyozott doboz–cső kompromisszum miatt maradhat. Az azonos egyszerű kapcsolópár egyértelmű K ere közbenső dobozon is folytatható, kézi kötés/bontás érintetlen.
- A teljes próbaház 50 cm-nél: 20 kör, 2 elosztói cső (50 és 32 mm, 48 és 12 ér); marás 114,70 m, cső 120,90 m, vezeték 718,00 m, párhuzamos többlet 5,20 m, 22 valódi elágazási doboz, 43 modellezett kötési csoport. A v3 120,65 m marás, 149,75 m cső, 716,05 m ér, 28,20 m párhuzamos többlet, 13 doboz és 44 kötési csoport. A dobozszám és az összes külön csődarab száma nőtt; 18 dobozos alternatíva is van, hosszabb közös nyomvonalakkal. A 8. eredeti elfogadási teszt (legfeljebb a v3 jelölt dobozszáma) ezért továbbra sem teljesül; nem változtattuk meg a tesztet.
- A teljes villamos méretezés és a konkrét doboztérfogat, cső hajlíthatóság/behúzhatóság továbbra sem igazolt, a 10. teszt piros. Csak próba.
