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
