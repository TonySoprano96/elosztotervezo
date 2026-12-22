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
})(typeof globalThis !== 'undefined' ? globalThis : this);
