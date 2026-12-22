# Napló: szabad 3D szerkesztés

- 2026-12-22: a felhasználó elindította. Előre az 5. és a 6. feladat készül, a `js/home3d.js`-ben; a `js/home-ui.js`, `js/home.js`, `js/home-draw.js` és `js/home-pipe.js` fájlokat közben más munka írja, ezért azokhoz itt nem nyúlunk. A 6. feladat csőpontra vonatkozó része a nyomvonal 3D-s rajza (`TERV.md`, 13.) után fejezhető be.
- Az ág alapja: ralph/lakastervezo caacd52 (11. feladat kész) és a finom kismegszakító (claude/project-thread-7n47ug).
- 2026-12-22, 5. feladat kész: ET.home3dCamera, home3dSpot, home3dRay, home3dOn, home3dPick (js/home3d.js, leírás a fejlécben); a kép változatlan. A 7.-nek: ajtón, ablakon állva a szerelvény csak akkor nyer, ha a közepe közelebb van; iPaden kipróbálandó. A 9.-nek: áttetsző falra koppintva a mögötte lévő a találat, az áttetsző fal a through listában. A cső a targets() függvényben vehető fel. 145 + 100 számítási és 125 lakás-képernyőteszt rendben.
- 2026-12-22: a lakástervező 12. feladata (nyomvonal berajzolása) beolvasztva. Megfigyelés: a screen.test.js 3/4. része egyszer beragadt, amikor közben más tesztek is futottak; egyedül futtatva sikeres (45). Az oka nem ismert.
