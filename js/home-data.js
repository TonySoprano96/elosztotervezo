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
     short: a választósorban, ahol az eszköz neve már látszik. */
  ET.FITTINGS = {
    eloszto: { name: 'Elosztószekrény', tool: 'eloszto', single: true },
    dugalj: { name: 'Dugalj', tool: 'dugalj', count: 5 },
    kapcsolo: { name: 'Egypólusú kapcsoló', short: 'Egypólusú', tool: 'kapcsolo' },
    csillar: { name: 'Csillárkapcsoló', short: 'Csillár', tool: 'kapcsolo' },
    valto: { name: 'Váltókapcsoló', short: 'Váltó', tool: 'kapcsolo' },
    kereszt: { name: 'Keresztkapcsoló', short: 'Kereszt', tool: 'kapcsolo' },
    lampa: { name: 'Lámpa', tool: 'lampa', ceil: true },
    kiallas1: { name: 'Egyfázisú kiállás', short: 'Egyfázisú', tool: 'kiallas', ceil: true },
    kiallas3: { name: 'Háromfázisú kiállás', short: 'Háromfázisú', tool: 'kiallas', ceil: true },
    doboz: { name: 'Kötődoboz', tool: 'doboz', ceil: true },
    egyeb: { name: 'Egyéb', tool: 'doboz', ceil: true }
  };

  /* Alapmagasság eszközönként, mm: a kész padlótól a szerelvény közepéig.
     Forrás: a felhasználó jóváhagyta, 2026-12-22 (TERV.md, K2). Tervenként átírható (p.home.heights).
     Amelyik eszköz nincs itt (fali lámpa, kiállás, doboz, egyéb), annál a program kérdez. */
  ET.FITTING_HEIGHTS = { dugalj: 300, kapcsolo: 1100, eloszto: 1500 };
  ET.COUNTER_HEIGHT = 1100; // konyhapult fölötti dugalj; jóváhagyva ugyanakkor

  /* Milyen mélyen megy a cső, mm: az aljzatban a kész padló alatt, a födémben a mennyezet fölött.
     Forrás: a felhasználó jóváhagyta, 2026-12-22 (TERV.md, K3). Tervenként átírható (p.home.depths). */
  ET.PIPE_DEPTHS = { aljzat: 80, fodem: 50 };

  /* Az új fali cső ennyivel megy a kész mennyezet alatt, mm.
     Forrás: a felhasználó jóváhagyta, 2026-12-22 (TERV.md, 12/b). Tervenként (p.home.below) és csövenként is átírható; a meglévő csövek nem változnak tőle. */
  ET.PIPE_BELOW = 400;

  /* Választható gégecsőméretek, mm. Alapméret nincs. Forrás: a felhasználó, 2026-12-22 (TERV.md, 12/d). Mellettük saját méret is írható. */
  ET.PIPE_SIZES = [16, 20, 25, 32];
  // Ezen kívüli saját méretet nem fogad el, mm. Nem szakmai érték, csak elírás-szűrő.
  ET.PIPE_SIZE_LIMITS = { min: 5, max: 200 };

  // A diktálásban felismert szobanevek, ékezet nélkül, kisbetűvel. Más név is lehet: a mondat elején, a méretek előtt.
  ET.ROOM_WORDS = ('nappali konyha halo haloszoba furdo furdoszoba wc vece mosdo eloszoba eloter folyoso kozlekedo etkezo gyerekszoba vendegszoba dolgozo dolgozoszoba ' +
    'kamra spajz eleskamra gardrob garazs terasz erkely loggia lepcsohaz mosokonyha tarolo pince padlas iroda kazanhaz szoba helyiseg').split(' ');
})(typeof globalThis !== 'undefined' ? globalThis : this);
