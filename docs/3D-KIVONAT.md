# 3D kivonat

3D-s munka előtt ezt olvasd el. Minden sora kötelező. A részletes szabálykönyvből (`docs/3D-SZABALYKONYV.md`) csak azt a fejezetet nyisd meg, amelyiket a feladat érinti:

| Ha a feladat… | Fejezet |
| --- | --- |
| új vagy átalakított készülék, forma, anyag, felirat | 2. és 6. |
| a lakás 3D képe: fal, röntgen, cső, szerelvény, felirat | 3. és 6. |
| húzás, kamera, találat a 3D képen | 4. és 5. |
| rajzolás vagy újraszámolás módja, sebesség | 5. |
| új adat vagy mértan a 3D-ben, tengelyek, csúcsadatok | 1. |

Egy fejezet kiírása: `sed -n '/^## 3\./,/^## 4\./p' docs/3D-SZABALYKONYV.md`

## Felépítés
- Két külön rajz van: készülék (`js/view3d.js`, y felfelé), lakás (`js/home3d.js`, y lefelé). Ne vond össze, ne legyen harmadik; az egyik feladata a másikat ne változtassa.
- A 3D nem tárol adatot, minden a `p.home`-ból számolódik. Az `ET.HOME3D_DRAW` értékei csak rajziak.
- Mértani szabály egy helyen van, képernyő nélkül számolható és tesztelt. Falszámítás: `ET.homeWalls`. Az alaprajz és a 3D ugyanazt a függvényt hívja.

## Kinézet
- Készüléket csak a felhasználó fotója alapján formázz (`/mnt/project-files/kepek/minta/`). Ha nincs fotó, állj meg, és jelezd. Becsült méret mellé: „becsült, fotóról”.
- A kész építőelemeket és anyagszíneket használd. A minta a kismegszakító (`buildSwitch`). Nincs késéles sarok, a lyuk valódi kivágás, a fényt elemenként ne állítsd.
- Gyártói név, logó, termékfotó, külső 3D könyvtár, letöltött modell vagy textúra tilos.
- Ami az alaprajzon látszik, az 3D-ben is látszik és szerkeszthető; új elemfajta csak így kész.
- Hibás helyű elem ott látszik, ahová tették, pirossal; elrejteni tilos. Hiányzó méret: csíkos vagy borostyánszín, „?” jellel.
- Szerelvény hátlapja a fal síkján van. Két felület ne essen egy síkba (legalább 1 mm). A cső mindig látszik. Az áttetsző falak rajzolási sorrendje marad.
- Lakásszín a `LIGHT` és a `DARK` palettába is kerül. A lakás 3D stílusai `h3-` kezdetűek.

## Szerkesztés
- Kamera, találat, húzás: a meglévő `ET.home3d…` függvényekkel. Másikat vagy külön eseménykezelőt a vászonra ne írj.
- Húzás közben csak a kép változik, a kamera áll. A terv elengedéskor, egy visszavonható lépésben módosul. Félbeszakadt mozdulatnál minden visszaáll.
- Az ujj ne takarja, amit mozgat. A program nem tilt, csak szól, kivéve, ami mértanilag lehetetlen.

## Sebesség
- Húzás közben tilos az egész lakást újraszámolni. Képkockánként legfeljebb 8 ms saját munka (négyszer lassítva 16 ms), új tömb és WebGL-tároló nélkül. Elengedés után 150 ms-on belül teljes kép.
- Csak változáskor rajzolj, álló képnél nincs futó `requestAnimationFrame`. Elemenként ne nyiss új WebGL-környezetet. WebGL 1-gyel, bővítmény nélkül is jó legyen.
- Lakás legfeljebb 200 000 háromszög, szerelvény 3 000. A vászon legfeljebb kétszeres sűrűségű.
- A programidőt mérd, a fejlesztői gép képkockaszáma nem bizonyít semmit.

## Mikor van kész
- Látható elem csak akkor kész, ha a képét a fotó mellé tetted, megnézted, és az eltéréseket javítottad vagy leírtad (6. fejezet, legfeljebb három kör). Kicsiben (390 képpont) és sötét módban is nézd meg. A sikeres teszt nem elég.
- Amihez nincs értelme fotónak (fal, padló, méretvonal), ott a jóváhagyott látványterv vagy a felhasználó véleménye a mérce.
- Új építőelem, anyag vagy mért sebesség a szabálykönyvbe kerül, ugyanabban a feladatban. Ha a szabály és a kód ellentmond, ne válassz: jelezd.
