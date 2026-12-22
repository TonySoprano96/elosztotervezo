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

  // A diktálásban felismert szobanevek, ékezet nélkül, kisbetűvel. Más név is lehet: a mondat elején, a méretek előtt.
  ET.ROOM_WORDS = ('nappali konyha halo haloszoba furdo furdoszoba wc vece mosdo eloszoba eloter folyoso kozlekedo etkezo gyerekszoba vendegszoba dolgozo dolgozoszoba ' +
    'kamra spajz eleskamra gardrob garazs terasz erkely loggia lepcsohaz mosokonyha tarolo pince padlas iroda kazanhaz szoba helyiseg').split(' ');
})(typeof globalThis !== 'undefined' ? globalThis : this);
