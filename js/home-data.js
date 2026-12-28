/* Lakástervező – listák és alapértékek.
   Szakmai érték csak a felhasználó jóváhagyásával kerülhet ide, forrással: „felhasználó, dátum”. */
(function (root) {
  'use strict';
  var ET = root.ET = root.ET || {};

  // Nyílásfajták. sill: van parapetje (a kész padlótól a nyílás aljáig mért magasság)
  ET.OPENINGS = {
    ajto: { name: 'Ajtó' },
    ablak: { name: 'Ablak', sill: true },
    atjaro: { name: 'Átjáró' }
  };

  // Mikor kérdezzen rá a program egy bediktált méretre, mm. Nem szakmai érték, csak elírás-szűrő: ezen kívül kérdez, de nem utasít el.
  ET.DICT_LIMITS = {
    wall: { min: 100, max: 20000 },    // fal hossza
    height: { min: 1800, max: 6000 },  // belmagasság
    width: { min: 300, max: 6000 }     // nyílás szélessége
  };

  // Ennél vastagabb falat nem fogad el, mm. Nem szakmai érték, csak elírás-szűrő: a „120” centiben biztosan milliméter akart lenni.
  ET.THICK_MAX = 1000;

  /* Szerelvényfajták. tool: melyik eszközzel tehető le (a sáv egy gombja); ceil: mennyezetre is kerülhet; count: eddig sorolható; single: tervenként egy.
     short: a választósorban, ahol az eszköz neve már látszik; three: háromfázisú kör kell neki.
     gep: { noun, ctype, size } névvel ellátott készülék: a köre neve és típusa ebből adódik; size: a kismegszakító és a keresztmetszet a teljesítményhez nő (ET.hintCircuit) */
  ET.FITTINGS = {
    eloszto: { name: 'Elosztószekrény', tool: 'eloszto', single: true },
    kiselo: { name: 'Kis elosztó, olcsó áram', tool: 'kiselo', single: true },
    dugalj: { name: 'Dugalj', tool: 'dugalj', count: 5 },
    kapcsolo: { name: 'Egypólusú kapcsoló', short: 'Egypólusú', tool: 'kapcsolo' },
    csillar: { name: 'Csillárkapcsoló', short: 'Csillár', tool: 'kapcsolo' },
    valto: { name: 'Váltókapcsoló', short: 'Váltó', tool: 'kapcsolo' },
    kereszt: { name: 'Keresztkapcsoló', short: 'Kereszt', tool: 'kapcsolo' },
    lampa: { name: 'Lámpa', tool: 'lampa', ceil: true },
    klima: { name: 'Klíma', tool: 'kiallas', ceil: true, gep: { noun: 'klíma', ctype: 'klima' } },
    fozolap3: { name: 'Főzőlap, háromfázisú', short: 'Főzőlap 3F', tool: 'kiallas', three: true, gep: { noun: 'főzőlap', ctype: 'tuzhely', size: true } },
    fozolap1: { name: 'Főzőlap, egyfázisú', short: 'Főzőlap 1F', tool: 'kiallas', gep: { noun: 'főzőlap', ctype: 'tuzhely', size: true } },
    suto: { name: 'Sütő', tool: 'kiallas', gep: { noun: 'sütő', ctype: 'dugalj' } },
    bojler: { name: 'Bojler', tool: 'kiallas', gep: { noun: 'bojler', ctype: 'bojler' } },
    kiallas1: { name: 'Egyfázisú kiállás', short: 'Kiállás 1F', tool: 'kiallas', ceil: true },
    kiallas3: { name: 'Háromfázisú kiállás', short: 'Kiállás 3F', tool: 'kiallas', ceil: true, three: true },
    doboz: { name: 'Kötődoboz', tool: 'doboz', ceil: true },
    egyeb: { name: 'Egyéb', tool: 'doboz', ceil: true }
  };

  /* Az automatikus csövezés nyomvonalának szabályai, mm (js/home-auto.js). Rajzi alapértékek, nem előírások; a 15 cm nyílástól és a 20 cm saroktól német ajánlás közepe, illetve a sávján belül van. A jelzések határai: js/home-route.js.
     opening: ennyivel megy le a cső az ajtó, ablak széle mellett; boxDoor: a doboz közepe legalább ennyire az ajtó szélétől; boxNear: ennél messzebb már nem az ajtó mellett van;
     boxCorner: a doboz ennyire a saroktól; boxApart: más szerelvénytől, előbb a kényelmes, helyhiányban a kisebb; maxSpine: ennél vastagabb gerincet magától nem választ */
  ET.ROUTE = { opening: 150, boxDoor: 150, boxNear: 1000, boxCorner: 200, boxApart: [450, 300, 150], maxSpine: 32 };

  /* Hány ér megy a kötődobozból a kapcsolóhoz és a lámpához, és melyik mi (TERV.md, K5; a darabszám csövenként átírható).
     L: fázis, K: kapcsolt, J: váltó- vagy keresztszál; '': fázis vagy kapcsolt, a váltópár melyik tagja. A lámpa csillárkapcsolóval két kapcsolt eret kap. */
  ET.END_CORES = { kapcsolo: ['L', 'K'], csillar: ['L', 'K', 'K'], valto: ['', 'J', 'J'], kereszt: ['J', 'J', 'J', 'J'], lampa: ['K', 'N', 'PE'], lampa2: ['K', 'N', 'PE', 'K'] };

  /* Alapmagasság eszközönként, mm: a kész padlótól a szerelvény közepéig.
     Forrás: a felhasználó jóváhagyta, 2026-12-22 (TERV.md, K2). Tervenként átírható (p.home.heights).
     Amelyik eszköz nincs itt (fali lámpa, kiállás, doboz, egyéb), annál a program kérdez. */
  ET.FITTING_HEIGHTS = { dugalj: 300, kapcsolo: 1100, eloszto: 1500 };
  ET.COUNTER_HEIGHT = 1100; // konyhapult fölötti dugalj; jóváhagyva ugyanakkor

  /* Milyen mélyen megy a cső, mm: az aljzatban a kész padló alatt, a födémben a mennyezet fölött.
     Forrás: a felhasználó, 2026-12-22 (TERV.md, K3); az aljzat 80-ról 50-re a 2026-12-24-i kérésével. Tervenként átírható (p.home.depths). */
  ET.PIPE_DEPTHS = { aljzat: 50, fodem: 50 };

  /* Az új fali cső ennyivel megy a kész mennyezet alatt, mm.
     Forrás: a felhasználó, 2026-12-24 (előtte 400, 2026-12-22; TERV.md, 12/b). Tervenként (p.home.below) és csövenként is átírható; a meglévő csövek nem változnak tőle. */
  ET.PIPE_BELOW = 300;

  /* Választható gégecsőméretek, mm. Alapméret nincs. Forrás: a felhasználó, 2026-12-22 (TERV.md, 12/d), a 40 és az 50: 2026-12-23 (13/f). Mellettük saját méret is írható. */
  ET.PIPE_SIZES = [16, 20, 25, 32, 40, 50];
  // Ezen kívüli saját méretet nem fogad el, mm. Nem szakmai érték, csak elírás-szűrő.
  ET.PIPE_SIZE_LIMITS = { min: 5, max: 200 };

  // Egyerű vezeték a csőben: választható keresztmetszetek, mm². Forrás: Szilveszter, 2026-12-23 (TERV.md, 13/f)
  ET.WIRE_SIZES = [1.5, 2.5, 4, 6, 10, 16];
  /* Csőtelítettség: hány egyforma vezeték fér a csőbe. { cső: a WIRE_SIZES sorrendjében [eddig elfér, eddig szoros] }; null: egy szál sem fér el.
     Csak erre az egy táblázatra épül minden jelzés (js/home-wire.js). Forrás: Szilveszter, 2026-12-23 (TERV.md, 13/f). */
  ET.PIPE_FILL = {
    //    1,5       2,5       4         6         10        16 mm²
    16: [[4, 5],   [3, 3],   [3, 3],   [2, 2],   [1, 1],   null],     // belső Ø 10,7
    20: [[7, 10],  [5, 6],   [5, 5],   [4, 4],   [2, 2],   [1, 1]],   // 14,1
    25: [[13, 17], [8, 11],  [8, 8],   [7, 7],   [3, 3],   [2, 2]],   // 18,3
    32: [[23, 30], [15, 20], [15, 15], [12, 12], [6, 6],   [4, 4]],   // 24,3
    40: [[38, 49], [25, 33], [25, 25], [21, 21], [11, 11], [7, 7]],   // 31,2
    50: [[61, 80], [41, 54], [41, 41], [33, 33], [18, 18], [12, 12]]  // 39,6
  };
  /* Egyerű vezeték fajtája; megadni nem kötelező, alapértéke nincs. Szabványos jelölések; Szilveszter kérése (2026-12-23), hogy a fajta is megadható legyen. */
  ET.WIRE_TYPES = { 'H07V-U': 'MCu, tömör', 'H07V-R': 'sodrott', 'H07V-K': 'MKH, hajlékony' };
  // Ráhagyás a csőre és a vezetékre, %. Forrás: a felhasználó, 2026-12-22 (TERV.md). Tervenként átírható (p.home.spare).
  ET.HOME_SPARE = 20;
  // Egy ér szerepe a kötődobozban. A színek a rajz színei (a fázis, nulla, föld az ET.WIRE_LOOK-é), nem előírás.
  ET.CORE_ROLES = { L: 'Fázis', L1: 'Fázis L1', L2: 'Fázis L2', L3: 'Fázis L3', N: 'Nulla', PE: 'Föld', K: 'Kapcsolt fázis', J: 'Játszószál' };
  // Ennél több vezetéket egy tételben nem fogad el. Nem szakmai érték, csak elírás-szűrő.
  ET.WIRE_MAX = 200;

  // A diktálásban felismert szobanevek, ékezet nélkül, kisbetűvel. Más név is lehet: a mondat elején, a méretek előtt.
  ET.ROOM_WORDS = ('nappali konyha halo haloszoba furdo furdoszoba wc vece mosdo eloszoba eloter folyoso kozlekedo etkezo gyerekszoba vendegszoba dolgozo dolgozoszoba ' +
    'kamra spajz eleskamra gardrob garazs terasz erkely loggia lepcsohaz mosokonyha tarolo pince padlas iroda kazanhaz szoba helyiseg').split(' ');
})(typeof globalThis !== 'undefined' ? globalThis : this);
