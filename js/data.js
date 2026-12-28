/* Elosztószekrény-tervező – készülékkatalógus, alapbeállítások, sablonok.
   Sima JavaScript, nincs külső függőség. Minden a globális ET objektumba kerül. */
(function (root) {
  'use strict';
  var ET = root.ET = root.ET || {};

  // ---- Segédlisták ----
  var IN_MCB = [2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63];
  var IN_FI = [25, 40, 63];
  var CS = [1.5, 2.5, 4, 6, 10, 16, 25];

  function sel(key, label, options, extra) {
    var f = { key: key, label: label, type: 'select', options: options };
    if (extra) for (var k in extra) f[k] = extra[k];
    return f;
  }

  // ---- Készülékek szélessége ----
  // Forrás: a felhasználó táblázata, 2026-12-22, milliméterben. A modulszám ebből számolódik (ET.toModules), máshol nem szerepel.
  ET.MODULE_MM = 17.5;
  ET.WIDTH_MM = {
    mcb: { '1P': 18, '2P': 36, '3P': 54, '4P': 72 },
    kombi: { '1P+N': 36, '3P+N': 72 },
    fi: { '2P': 36, '4P': 72 },
    spd: { '1P+N': 70, '3P+N': 140 },
    fokapcsolo: { '1P': 18, '2P': 36, '3P': 54, '4P': 72, '3P forgókaros': 90 }, // a forgókaros a felhasználó fotóján lévő termék szélessége; más pólusszámra nincs adat
    impulzusrele: 18,
    fazisjelzo: 18,
    jelzolampa: 18,
    magneskapcsolo: { '2P 25': 36, '4P 25': 72, '4P 40': 72, '4P 63': 72 }, // pólus és névleges áram (A)
    csengotrafo: 72,
    csengo: 18, // a felhasználó fotóján lévő termék
    idokapcsolo: { 'digitális': 54, 'analóg': 54, 'digitális, 1 modulos': 18 }, // az 1 modulos a felhasználó fotóján lévő termék
    alkonykapcsolo: 45, // a felhasználó fotóján lévő termék
    dindugalj: 54,
    almero: { '1F': 18, '3F 63': 90, '3F 125': 105 },
    atkapcsolo: 105,
    fosorkapocs: 176, // Legrand, 16 csatlakozós
    fokapocs: 36.5, // fővezeték leágazó sorkapocs, pólusonként (Tracon FLECU)
    npeblokk: 276 // Legrand, 33 csatlakozós
  };
  ET.toModules = function (mm) { return Math.round(mm / ET.MODULE_MM); };
  // Modulszám a táblázatból; amire nincs benne sor, ott other, a program korábbi értéke marad
  function wide(type, key, other) {
    var mm = key === undefined ? ET.WIDTH_MM[type] : ET.WIDTH_MM[type][key];
    return mm ? ET.toModules(mm) : other;
  }
  // A mágneskapcsoló szélessége a táblázat előtt; a 20 A-es és a 2P 40–63 A-es kivitelre most is ez érvényes, mert a táblázatban nincs benne
  function oldContactor(p) { return p.contacts === '2 záró' && p.In <= 25 ? 1 : (p.In >= 40 ? 3 : 2); }

  // Kategóriák: a rajz színsávja és a jelmagyarázat ezek alapján készül.
  ET.CATEGORIES = {
    ka: { name: 'Főelosztó kapocs', color: '#0E7490' },
    fo: { name: 'Főkapcsoló', color: '#B42318' },
    tv: { name: 'Túlfeszültség-védelem', color: '#6941C6' },
    fi: { name: 'FI-relé', color: '#B54708' },
    mcb: { name: 'Kismegszakító', color: '#1D4ED8' },
    egy: { name: 'Egyéb', color: '#475467' },
    vak: { name: 'Vakfedél', color: '#CBD5E1' }
  };

  // Főelosztó kapocs: egy készülék egy vezetőt visz. 1 fázisnál 3, 3 fázisnál 5 kapocs kell (a felhasználó szabálya).
  // params.pole: 'L1', 'L2', 'L3', 'N' vagy 'PE'; 1 fázisnál csak L1 van, a felirata L
  ET.poles = function (supply) { return supply === '3F' ? ['L1', 'L2', 'L3', 'N', 'PE'] : ['L1', 'N', 'PE']; };
  ET.poleName = function (p) { return p.pole === 'L1' && p.ph !== '3F' ? 'L' : p.pole; };
  function poleOptions(p) {
    var list = ET.poles(p.ph); if (list.indexOf(p.pole) < 0) list.push(p.pole);
    return list.map(function (x) { return { v: x, t: ET.poleName({ pole: x, ph: p.ph }) }; });
  }

  // ---- Készüléktípusok ----
  // fields: a szerkesztő űrlap mezői (az options és a show, vagyis hogy látszik-e, lehet a params függvénye is);
  // modules(p): hány modul széles alapból (készülékenként a dev.width írja felül, lásd ET.modulesOf); sized: a szélesség a mezői között van;
  // oldModules(p): a táblázat előtti szélesség, ha eltér; a korábban mentett tervek készülékei ezt tartják meg (ET.normalize);
  // create: az új készülék adatai, ahol a defaults, vagyis a fájlból hiányzó adat pótlása más; menu: megnevezés a készülékválasztóban;
  // hint: mit takar pontosan; carries: ezeket a vezetőket fogadó sorkapocs, külön főelosztó kapocs ezekhez nem hiányzik;
  // label(p): rövid felirat a rajzon; bom(p): megnevezés az anyagjegyzékben;
  // nem kötelező: general = közös megnevezés, ennek az ára és cikkszáma érvényes, amíg a tételnek nincs sajátja.
  ET.TYPES = {
    // params.ph a terv betápját követi (ET.setSupply), kézzel nem állítható; params.w: a kapocs szélessége.
    // Egy kapocs valójában kb. 1,3 modul, a program 2-vel számol (a felhasználó adatai).
    fokapocs: {
      name: 'Főelosztó kapocs', cat: 'ka', general: 'Főelosztó kapocs', sized: true,
      hint: 'Fővezeték leágazó sorkapocs, pólusonként egy, pl. Tracon FLECU.',
      fields: [sel('pole', 'Vezető', poleOptions), sel('w', 'Szélesség (modul)', [1, 2, 3], { num: true })],
      defaults: { ph: '1F', pole: 'L1', w: wide('fokapocs') },
      modules: function (p) { return p.w > 0 ? Math.ceil(p.w) : wide('fokapocs'); },
      label: function (p) { return { t: ET.poleName(p), c: '' }; },
      bom: function (p) { return 'Főelosztó kapocs ' + ET.poleName(p); }
    },
    fosorkapocs: {
      name: 'Főelosztó sorkapocs 4P', cat: 'ka', carries: ['L1', 'L2', 'L3', 'N'], hint: 'Egy tömb, benne L1, L2, L3 és N, 125 A, pl. Legrand, 16 csatlakozós.',
      fields: [], defaults: {},
      modules: function () { return wide('fosorkapocs'); },
      label: function () { return { t: '125 A', c: '' }; },
      bom: function () { return 'Főelosztó sorkapocs 4P 125 A'; }
    },
    // A nulla és a PE sorkapcsa, ezért nincs betápja, és nem is lehet forrás (ET.takesFeed)
    npeblokk: {
      name: 'N/PE sorkapocs-blokk', cat: 'ka', carries: ['N', 'PE'], hint: 'Egy tömb a nulla- és a PE-vezetőknek, pl. Legrand, 33 csatlakozós.',
      fields: [], defaults: {},
      modules: function () { return wide('npeblokk'); },
      label: function () { return { t: 'N/PE', c: '' }; },
      bom: function () { return 'N/PE sorkapocs-blokk'; }
    },
    fokapcsolo: {
      name: 'Főkapcsoló', cat: 'fo',
      fields: [sel('poles', 'Pólus', ['1P', '2P', '3P', '4P']), sel('In', 'Névleges áram (A)', [25, 32, 40, 63, 80, 100], { num: true }), sel('style', 'Kivitel', ['billenőkaros', 'forgókaros'])],
      defaults: { poles: '2P', In: 40 }, // style: ha nincs megadva, billenőkaros
      modules: function (p) { return wide('fokapcsolo', p.style === 'forgókaros' ? p.poles + ' forgókaros' : p.poles, wide('fokapcsolo', p.poles, 2)); },
      label: function (p) { return { t: 'FK', c: p.In + ' A' }; },
      bom: function (p) { return 'Főkapcsoló ' + p.poles + ' ' + p.In + ' A' + (p.style === 'forgókaros' ? ' forgókaros' : ''); }
    },
    spd: {
      name: 'Túlfeszültség-levezető', cat: 'tv',
      fields: [sel('cls', 'Osztály', ['T1+T2', 'T2']), sel('poles', 'Kivitel', ['1P+N', '3P+N'])],
      defaults: { cls: 'T1+T2', poles: '1P+N' },
      modules: function (p) { return wide('spd', p.poles, wide('spd', '1P+N')); },
      oldModules: function (p) { return p.poles === '3P+N' ? 4 : 2; },
      label: function (p) { return { t: p.cls, c: 'SPD' }; },
      bom: function (p) { return 'Túlfeszültség-levezető ' + p.cls + ' ' + p.poles; }
    },
    fi: {
      name: 'FI-relé', cat: 'fi', rcd: true,
      fields: [sel('poles', 'Pólus', ['2P', '4P']), sel('In', 'Névleges áram (A)', IN_FI, { num: true }),
        sel('idn', 'Érzékenység (mA)', [10, 30, 100, 300], { num: true }), sel('rtype', 'Típus', ['AC', 'A', 'F', 'B'])],
      defaults: { poles: '2P', In: 40, idn: 30, rtype: 'A' },
      modules: function (p) { return wide('fi', p.poles, 2); },
      label: function (p) { return { t: 'FI ' + p.rtype, c: p.idn + ' mA' }; },
      bom: function (p) { return 'FI-relé ' + p.poles + ' ' + p.In + ' A ' + p.idn + ' mA ' + p.rtype + ' típus'; }
    },
    kombi: {
      name: 'FI/kismegszakító kombi', cat: 'fi', rcd: true, circuit: true,
      fields: [sel('char', 'Jelleg', ['B', 'C']), sel('In', 'Névleges áram (A)', [6, 10, 13, 16, 20, 25, 32], { num: true }), sel('poles', 'Pólus', ['1P+N', '3P+N']),
        sel('idn', 'Érzékenység (mA)', [10, 30, 100], { num: true }), sel('rtype', 'FI típus', ['AC', 'A', 'F', 'B']),
        sel('kA', 'Zárlati képesség (kA)', [6, 10], { num: true })],
      defaults: { char: 'B', In: 16, idn: 30, rtype: 'A', kA: 6, poles: '1P+N' },
      modules: function (p) { return wide('kombi', p.poles, 2); },
      label: function (p) { return { t: p.char + p.In, c: 'FI ' + p.idn }; },
      bom: function (p) { return 'FI/kismegszakító ' + p.char + p.In + (p.poles === '3P+N' ? ' 3P+N' : '') + ' ' + p.idn + ' mA ' + p.rtype + ' típus ' + p.kA + ' kA'; }
    },
    mcb: {
      name: 'Kismegszakító', cat: 'mcb', circuit: true,
      fields: [sel('char', 'Jelleg', ['B', 'C', 'D']), sel('In', 'Névleges áram (A)', IN_MCB, { num: true }),
        sel('poles', 'Pólus', ['1P', '1P+N', '2P', '3P', '4P']), sel('kA', 'Zárlati képesség (kA)', [6, 10], { num: true })],
      defaults: { char: 'B', In: 16, poles: '1P', kA: 6 },
      modules: function (p) { return wide('mcb', p.poles, p.poles === '1P+N' ? 2 : 1); }, // az 1P+N nincs a táblázatban
      label: function (p) { return { t: p.char + p.In, c: '' }; },
      bom: function (p) { return 'Kismegszakító ' + p.char + p.In + ' ' + p.poles + ' ' + p.kA + ' kA'; }
    },
    fazisjelzo: {
      name: 'Fázisjelző', cat: 'egy', fields: [], defaults: {},
      modules: function () { return wide('fazisjelzo'); },
      label: function () { return { t: 'L', c: 'jelző' }; },
      bom: function () { return 'Fázisjelző lámpa'; }
    },
    jelzolampa: {
      name: 'Jelzőlámpa', cat: 'egy', fields: [], defaults: {},
      modules: function () { return wide('jelzolampa'); },
      label: function () { return { t: 'Lámpa', c: '' }; },
      bom: function () { return 'Jelzőlámpa'; }
    },
    // 3F: a szélesség a névleges áramtól függ. A korábban mentett tervben ez nincs megadva (In), és nem is pótoljuk
    almero: {
      name: 'Almérő', cat: 'egy', menu: 'Fogyasztásmérő (almérő)',
      fields: [sel('ph', 'Kivitel', ['1F', '3F']),
        sel('In', 'Névleges áram (A)', function (p) { return (p.In ? [] : [{ v: 0, t: 'nincs megadva' }]).concat(63, 125); }, { num: true, show: function (p) { return p.ph === '3F'; } }),
        sel('mid', 'Hitelesített (MID)', ['igen', 'nem'])],
      defaults: { ph: '1F', mid: 'igen' }, create: { In: 63 },
      modules: function (p) { return p.ph === '3F' ? wide('almero', '3F ' + (p.In || 63), wide('almero', '3F 63')) : wide('almero', '1F'); },
      oldModules: function (p) { return p.ph === '3F' ? 4 : 2; },
      label: function (p) { return { t: 'kWh', c: p.ph }; },
      bom: function (p) { return 'Almérő ' + p.ph + (p.ph === '3F' && p.In ? ' ' + p.In + ' A' : '') + (p.mid === 'igen' ? ' MID' : ''); }
    },
    magneskapcsolo: {
      name: 'Mágneskapcsoló', cat: 'egy',
      fields: [sel('In', 'Névleges áram (A)', [20, 25, 40, 63], { num: true }),
        sel('contacts', 'Pólus, érintkezők', [{ v: '2 záró', t: '2P (2 záró)' }, { v: '4 záró', t: '4P (4 záró)' }, { v: '2 záró + 2 bontó', t: '4P (2 záró + 2 bontó)' }])],
      defaults: { In: 20, contacts: '2 záró' }, create: { In: 25 },
      modules: function (p) { return wide('magneskapcsolo', (p.contacts === '2 záró' ? '2P ' : '4P ') + p.In, oldContactor(p)); },
      oldModules: oldContactor,
      label: function (p) { return { t: 'K', c: p.In + ' A' }; },
      bom: function (p) { return 'Mágneskapcsoló ' + p.In + ' A ' + p.contacts; }
    },
    impulzusrele: {
      name: 'Impulzusrelé', cat: 'egy', fields: [], defaults: {},
      modules: function () { return wide('impulzusrele'); },
      label: function () { return { t: 'Imp', c: 'relé' }; },
      bom: function () { return 'Impulzusrelé 16 A'; }
    },
    idokapcsolo: {
      name: 'Időkapcsoló', cat: 'egy', menu: 'Időkapcsoló (kapcsolóóra)',
      fields: [sel('kind', 'Kivitel', ['analóg', 'digitális', 'digitális, 1 modulos'])],
      defaults: { kind: 'digitális' },
      modules: function (p) { return wide('idokapcsolo', p.kind, wide('idokapcsolo', 'digitális')); },
      oldModules: function (p) { return p.kind === 'digitális' ? 2 : 1; },
      label: function () { return { t: 'Idő', c: 'kapcs.' }; },
      bom: function (p) { return 'Időkapcsoló, ' + p.kind; }
    },
    lepcsohazi: {
      name: 'Lépcsőházi automata', cat: 'egy', fields: [], defaults: {},
      modules: function () { return 1; },
      label: function () { return { t: 'Lépcs', c: 'aut.' }; },
      bom: function () { return 'Lépcsőházi automata'; }
    },
    alkonykapcsolo: {
      name: 'Alkonykapcsoló', cat: 'egy', hint: 'Asztronómiai, programozható, 10 A.', fields: [], defaults: {},
      modules: function () { return wide('alkonykapcsolo'); },
      label: function () { return { t: 'Alkony', c: '' }; },
      bom: function () { return 'Alkonykapcsoló, asztronómiai, 10 A'; }
    },
    csengotrafo: {
      name: 'Csengőtrafó', cat: 'egy',
      fields: [sel('v', 'Feszültség', ['8 V', '12 V', '8/12 V'])],
      defaults: { v: '8/12 V' },
      modules: function () { return wide('csengotrafo'); },
      oldModules: function () { return 2; },
      label: function (p) { return { t: 'Trafó', c: p.v }; },
      bom: function (p) { return 'Csengőtrafó ' + p.v; }
    },
    csengo: {
      name: 'Moduláris csengő', cat: 'egy', hint: '230 V AC, 80 dB, 5 VA.', fields: [], defaults: {},
      modules: function () { return wide('csengo'); },
      label: function () { return { t: 'Cseng', c: '' }; },
      bom: function () { return 'Moduláris csengő 230 V'; }
    },
    dindugalj: {
      name: 'DIN dugalj', cat: 'egy', fields: [], defaults: {},
      modules: function () { return wide('dindugalj'); },
      label: function () { return { t: '230 V', c: '' }; },
      bom: function () { return 'DIN sínre szerelhető dugalj'; }
    },
    atkapcsolo: {
      name: 'Kézi átkapcsoló 4P', cat: 'egy', fields: [], defaults: {},
      modules: function () { return wide('atkapcsolo'); },
      label: function () { return { t: 'I-0-II', c: '63 A' }; },
      bom: function () { return 'Kézi átkapcsoló 4P 63 A'; }
    },
    tapegyseg: {
      name: 'Tápegység', cat: 'egy',
      fields: [sel('v', 'Kimenet', ['12 V DC', '24 V DC']), sel('w', 'Teljesítmény (W)', [15, 30, 60, 100], { num: true })],
      defaults: { v: '24 V DC', w: 30 },
      modules: function (p) { return p.w >= 100 ? 6 : p.w >= 60 ? 4 : p.w >= 30 ? 3 : 2; },
      label: function (p) { return { t: 'Táp', c: p.v.replace(' DC', '') }; },
      bom: function (p) { return 'Tápegység ' + p.v + ' ' + p.w + ' W'; }
    },
    vakfedel: {
      name: 'Vakfedél (tartalék)', cat: 'vak', sized: true,
      fields: [sel('m', 'Szélesség (modul)', [1, 2, 3, 4, 6], { num: true })],
      defaults: { m: 1 },
      modules: function (p) { return p.m || 1; },
      label: function () { return { t: '', c: '' }; },
      bom: function () { return null; } // a vakfedél a tartozékoknál szerepel
    },
    egyeb: {
      name: 'Egyéb készülék', cat: 'egy', sized: true,
      fields: [{ key: 'name', label: 'Megnevezés', type: 'text' }, { key: 'short', label: 'Rövid jel a készüléken', type: 'text' },
        sel('m', 'Szélesség (modul)', [1, 2, 3, 4, 6, 8], { num: true })],
      defaults: { name: 'Egyéb készülék', short: 'Egyéb', m: 1 },
      modules: function (p) { return p.m || 1; },
      label: function (p) { return { t: p.short || 'Egyéb', c: '' }; },
      bom: function (p) { return p.name || 'Egyéb készülék'; }
    }
  };

  // ---- Csatlakozópontok ----
  // Vezetők: L1, L2, L3, N, PE, PEN; az 'L' tetszőleges fázis: azt veszi fel, amelyikre kötik.
  // poles: a pólusok balról jobbra, mindegyiknek felül és alul is van egy pontja, a kettő a készüléken belül össze van kötve;
  // input: a fázis szokásos bejövő oldala (alapból felül); a „honnan kap betápot” adatból készülő vezetékek ide mennek;
  // common: vezetőnként egyetlen közös pont, felülről és alulról is elérhető (kapcsok);
  // top, bottom: egymástól független pontok, a készülék nem viszi tovább a fázist (levezető); bottomPole: hányadik pólus alatt van az alsó pont
  // (a pólusok száma a felső pontoké), így a szélesebb kivitelnél is ugyanaz alatt a pólus alatt marad.
  // Az itt nem szereplő típusoknak L és N pólusa van. Mindegyik tömb vagy a params függvénye. A pontok listája: ET.pointsOf.
  // A felhasználó szabálya szerinti: kapcsok, levezető, FI (felül jön a betáp), kismegszakító (alul); a többi kiosztás semleges feltételezés.
  var LN = ['L', 'N'], LLL = ['L1', 'L2', 'L3'], LLLN = LLL.concat('N');
  function byPoles(p) { return { '1P': ['L'], '3P': LLL, '4P': LLLN, '3P+N': LLLN }[p.poles] || LN; }
  ET.POINTS = {
    fokapocs: { common: function (p) { return [p.pole]; } },
    fosorkapocs: { common: LLLN },
    npeblokk: { common: ['N', 'PE'] },
    spd: { top: function (p) { return p.poles === '3P+N' ? LLL.concat('PE') : ['L', 'PE']; }, bottom: ['N'], bottomPole: function (p) { return p.poles === '3P+N' ? 2 : 0; } },
    fokapcsolo: { poles: byPoles },
    fi: { poles: byPoles },
    kombi: { poles: byPoles },
    mcb: { poles: byPoles, input: 'bottom' },
    almero: { poles: function (p) { return p.ph === '3F' ? LLLN : LN; } },
    magneskapcsolo: { poles: function (p) { return p.contacts === '2 záró' ? LN : LLLN; } },
    atkapcsolo: { poles: LLLN },
    csengo: { bottom: LN, input: 'bottom' }, // a felhasználó fotóján csak alul van kapcsa
    vakfedel: { poles: [] }
  };
  ET.pointSpec = function (type) { return ET.POINTS[type] || { poles: LN }; };
  // A betáp pontjai; earthing: 'PEN' vagy 'N+PE'
  ET.supplyPoles = function (supply, earthing) { return (supply === '3F' ? LLL : ['L1']).concat(earthing === 'PEN' ? ['PEN'] : ['N', 'PE']); };

  // ---- A vezetékek és a csatlakozópontok színe a rajzon ----
  // Itt, egy helyen állítható. A fázisok színe a felhasználó döntése (2026-12-22): L1 fekete, L2 barna, L3 szürke; egy fázisnál az L fekete.
  // color: a vonal, a pont és a villás sín jelének színe (fehér felirat is olvasható rajta); name: a színe a jelmagyarázathoz;
  // dash: a vonal mintája mindenhol (stroke-dasharray, üres = folytonos), printDash: csak nyomtatásban, mert fekete-fehérben a szín nem látszik;
  // under: a minta hézagaiban látszó második szín. L: az egyfázisú vagy még ismeretlen fázis.
  ET.WIRE_LOOK = {
    L: { color: '#111418', name: 'fekete', dash: '' },
    L1: { color: '#111418', name: 'fekete', dash: '' },
    L2: { color: '#8F4714', name: 'barna', dash: '', printDash: '9 3.5' },
    L3: { color: '#6E7580', name: 'szürke', dash: '', printDash: '2.5 2.5' },
    N: { color: '#1D63D8', name: 'kék', dash: '' },
    PE: { color: '#15803D', name: 'zöld', dash: '' },
    PEN: { color: '#15803D', name: 'zöld és kék', dash: '6 6', under: '#1D63D8' }
  };

  // ---- Villás elosztósínek ----
  // A felhasználó képe szerint (2026-12-22): modulonként egy villa, 18 modulos szálban kapható, darabolható.
  // lanes: a sávok ismétlődő sorrendje, ahogy a sínre írva van. A sáv azt a vezetőt viszi, amelyikhez hozzáér; csak az N jelű sáv kötött.
  ET.BARS = {
    '1P': { name: 'Villás sín 1P', bom: 'Villás elosztósín 1P', lanes: ['L'] },
    '2P': { name: 'Villás sín 2P', bom: 'Villás elosztósín 2P', lanes: ['L1', 'L2'] },
    '3P': { name: 'Villás sín 3P', bom: 'Villás elosztósín 3P', lanes: ['L1', 'L2', 'L3'] },
    '3P+N': { name: 'Villás sín 3P+N', bom: 'Villás elosztósín 3P+N', lanes: ['N', 'L1', 'L2', 'L3'] }
  };
  ET.BAR_ORDER = ['1P', '2P', '3P', '3P+N'];
  ET.BAR_LENGTH = 18; // egy szál hossza modulban

  // ---- Nulla- és PE-gyűjtősín ----
  // Nem DIN sínre pattintott készülék, nem foglal modulhelyet: a sorok fölötti, közötti vagy alatti sávba kerül. Minden furata közös.
  ET.BUSBARS = {
    N: { name: 'Nullasín', bom: 'N-sín', hint: 'Közös nullapont, például az FI alsó N pontjának. Több is felvehető.' },
    PE: { name: 'PE-sín', bom: 'PE-sín', hint: 'Közös védőföldpont.' }
  };
  ET.BUSBAR_ORDER = ['N', 'PE'];
  // IDEIGLENES, a felhasználó adatára vár (a valódi sín hossza). len: az új sín hossza modulban; holes: a furatai (a felhasználó képe szerint 16);
  // perModule: egy modulra legfeljebb ennyi furat, hogy ujjal is eltalálható legyen; maxHoles: a legtöbb beállítható furat
  ET.BUSBAR = { len: 9, holes: 16, perModule: 2, maxHoles: 36 };

  // A „Készülék hozzáadása” lista sorrendje
  ET.TYPE_ORDER = ['mcb', 'fi', 'kombi', 'fokapocs', 'fosorkapocs', 'npeblokk', 'fokapcsolo', 'atkapcsolo', 'spd', 'fazisjelzo', 'jelzolampa', 'almero',
    'magneskapcsolo', 'impulzusrele', 'idokapcsolo', 'alkonykapcsolo', 'lepcsohazi', 'csengotrafo', 'csengo', 'dindugalj', 'tapegyseg', 'vakfedel', 'egyeb'];

  // ---- Áramkör-típusok ----
  // rcd30: kötelező 30 mA-es FI; lightRcd: lakásban világításra is előírt (figyelmeztetés)
  ET.CIRCUIT_TYPES = {
    vilagitas: { name: 'Világítás', light: true },
    dugalj: { name: 'Dugalj', rcd30: true },
    furdo: { name: 'Fürdő', rcd30: true },
    kulter: { name: 'Kültér', rcd30: true },
    tuzhely: { name: 'Tűzhely' },
    bojler: { name: 'Bojler' },
    klima: { name: 'Klíma', cos: 0.9 },
    ev: { name: 'EV-töltő', rcd30: true, ev: true },
    motor: { name: 'Motor', cos: 0.85 },
    egyeb: { name: 'Egyéb' }
  };
  ET.CIRCUIT_ORDER = ['vilagitas', 'dugalj', 'furdo', 'kulter', 'tuzhely', 'bojler', 'klima', 'ev', 'motor', 'egyeb'];
  ET.CS = CS;
  ET.MCB_IN = IN_MCB;
  ET.CABLES = ['NYM-J', 'NYY-J', 'MT', 'H07V-K', 'NYCY', 'Egyéb'];

  // Kábel terhelhetősége (A), réz, PVC, falban védőcsőben (B2 szerelési mód) –
  // tájékoztató értékek az MSZ HD 60364-5-52 alapján. [2 terhelt ér, 3 terhelt ér]
  ET.IZ = {
    1.5: [16.5, 15], 2.5: [23, 20], 4: [30, 27], 6: [38, 34], 10: [52, 46], 16: [69, 62], 25: [90, 80]
  };

  // ---- Alapbeállítások (a Beállítások oldalon átírhatók) ----
  ET.DEFAULT_SETTINGS = {
    company: { name: '', address: '', tax: '', phone: '', email: '' },
    vat: 27, // 0 = alanyi adómentes
    rules: {
      // saját gyakorlat: legnagyobb kismegszakító keresztmetszetenként
      maxMcb: { 1.5: 16, 2.5: 20, 4: 25, 6: 32, 10: 40, 16: 63, 25: 80 },
      vdropLight: 3, // % világításnál
      vdropOther: 5, // % egyéb köröknél
      maxPerFi: 6,
      reserve: 20, // % tartalékhely
      sameSizes: 'igen', // egy beírt magasság átmegy a többi ugyanolyanra (js/home-same.js); 'nem': kikapcsolva
      underSwitch: 'igen', // minden kapcsoló alá dugalj (js/home-pair.js: ET.socketUnder); 'nem': kikapcsolva
      doorSwitch: 30, // cm, a kapcsoló közepe az ajtónyílás szélétől (js/home-pair.js: ET.doorSpot); 0 vagy üres: kikapcsolva
      asym: 30, // % fázisaszimmetria
      // nyomvonal-ajánlások, csak jelzés (js/home-route.js, forrással); 0 vagy üres: kikapcsolva. A felhasználó még nem hagyta jóvá
      tipEdge: 10, // cm, függőleges cső saroktól, nyílástól
      tipFloor: 20, // cm, aljzatban a faltól
      tipPull: 15, // m, ennél hosszabb csőnél húzódoboz
      tipBends: 2, // ennél több irányváltásnál húzódoboz
      tipGroove: 20, // mm, ennél vastagabb cső hosszú vízszintes horonyban
      tipBath: 5, // cm, mélység a kád és a zuhany mellett
      // A szekrény elkészítése előtti, kihagyható kérdések (js/board-wire.js: ET.boardAnswers); null: nincs megadva, a program nem talál ki értéket
      wireMain: null, wireSpd: null, wireMcb: null, // mm²: betáp–kapcsok–főkapcsoló–FI és a sínek betápja; levezető N és PE; kismegszakítók bemenő vezetéke
      mainSwitch: null, mainIn: null, mainAt: null, // főkapcsoló: 'igen' | 'nem'; A; 'elott' | 'utan' = a kapcsok előtt vagy után
      boxMode: null, boxDepth: null, // szerelvénydoboz: 'kulon' = dugaljanként és kapcsolónként egy, a többes dugaljnál egy többes keret | 'csoport' = dugaljcsoportonként egy; 'normal' | 'mely'
      spareJoint: null, spareBox: null, spareBoard: null // cm, vezetékráhagyás kötődobozonként, szerelvénydobozonként, az elosztónál
    },
    // új körnél előtöltött értékek típusonként
    circuitDefaults: {
      vilagitas: { cs: 1.5, char: 'B', In: 10, cable: 'NYM-J', power: 0.5 },
      dugalj: { cs: 2.5, char: 'B', In: 16, cable: 'NYM-J', power: 2 },
      furdo: { cs: 2.5, char: 'B', In: 16, cable: 'NYM-J', power: 2 },
      kulter: { cs: 2.5, char: 'B', In: 16, cable: 'NYY-J', power: 1 },
      tuzhely: { cs: 2.5, char: 'B', In: 16, cable: 'NYM-J', power: 7 },
      bojler: { cs: 2.5, char: 'B', In: 16, cable: 'NYM-J', power: 2 },
      klima: { cs: 2.5, char: 'C', In: 16, cable: 'NYM-J', power: 2.5 },
      ev: { cs: 6, char: 'C', In: 32, cable: 'NYY-J', power: 7.4 },
      motor: { cs: 2.5, char: 'C', In: 16, cable: 'NYM-J', power: 2.2 },
      egyeb: { cs: 1.5, char: 'B', In: 10, cable: 'NYM-J', power: 0 }
    },
    labor: [
      { name: 'Elosztószekrény szerelése', unit: 'db', price: 0, auto: 'one' },
      { name: 'Áramkör bekötése', unit: 'kör', price: 0, auto: 'circuits' }
    ],
    prices: {}, // saját árlista: megnevezés -> nettó egységár (Ft)
    articles: {} // saját árlista: megnevezés -> gyártó / cikkszám
  };


  // ---- Valós szekrények (gyártói katalógus alapján, legrand.hu) ----
  // terminals: a doboz tartalmazza a védőföld (PE) és nulla (N) elosztókapcsot
  ET.ENCLOSURES = [];
  (function () {
    function add(ref, rows, modules, mount, door) {
      var mtxt = mount === 'Falon kívüli' ? 'falon kívüli' : 'téglafalba süllyeszthető';
      ET.ENCLOSURES.push({
        ref: ref, brand: 'Legrand', series: 'Practibox S', rows: rows, modules: modules, mount: mount, ip: 'IP40', door: door, terminals: true, style: 'ps',
        name: 'Legrand PractiboxS ' + rows + ' sor ' + modules + ' modul, ' + mtxt + ' kiselosztó, ' + (door === 'füst' ? 'átlátszó füstszínű' : 'fehér') + ' ajtóval, védőföld és nulla elosztókapoccsal'
      });
    }
    add('134204', 1, 4, 'Falon kívüli', 'fehér'); add('134208', 1, 8, 'Falon kívüli', 'fehér');
    add('135201', 1, 12, 'Falon kívüli', 'fehér'); add('135202', 2, 12, 'Falon kívüli', 'fehér');
    add('135203', 3, 12, 'Falon kívüli', 'fehér'); add('135204', 4, 12, 'Falon kívüli', 'fehér');
    add('137206', 1, 18, 'Falon kívüli', 'fehér'); add('137207', 2, 18, 'Falon kívüli', 'fehér');
    add('137208', 3, 18, 'Falon kívüli', 'fehér'); add('137209', 4, 18, 'Falon kívüli', 'fehér');
    add('137205', 1, 22, 'Falon kívüli', 'fehér');
    add('134214', 1, 4, 'Falon kívüli', 'füst'); add('134218', 1, 8, 'Falon kívüli', 'füst');
    add('135211', 1, 12, 'Falon kívüli', 'füst'); add('135212', 2, 12, 'Falon kívüli', 'füst');
    add('135213', 3, 12, 'Falon kívüli', 'füst'); add('135214', 4, 12, 'Falon kívüli', 'füst');
    add('137216', 1, 18, 'Falon kívüli', 'füst'); add('137217', 2, 18, 'Falon kívüli', 'füst');
    add('137218', 3, 18, 'Falon kívüli', 'füst'); add('137219', 4, 18, 'Falon kívüli', 'füst');
    add('137215', 1, 22, 'Falon kívüli', 'füst');
    add('135141', 1, 12, 'Süllyesztett', 'fehér'); add('135142', 2, 12, 'Süllyesztett', 'fehér');
    add('135143', 3, 12, 'Süllyesztett', 'fehér'); add('135144', 4, 12, 'Süllyesztett', 'fehér');
  })();
  ET.enclosure = function (ref) { return ET.ENCLOSURES.filter(function (e) { return e.ref === ref; })[0] || null; };

  // ---- Sablonok ----
  function c(name, ctype, phase, cs, length, power, extra) {
    var o = { name: name, ctype: ctype, phase: phase, cable: ctype === 'kulter' || ctype === 'ev' ? 'NYY-J' : 'NYM-J', cs: cs, length: length, power: power, rcd: 'auto', ev6: false };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  function mcb(ch, In, circ, poles) { return { type: 'mcb', params: { char: ch, In: In, poles: poles || '1P', kA: 6 }, circuit: circ }; }
  function dev(type, params) { return { type: type, params: params || {} }; }
  function terminals(supply) { return ET.poles(supply).map(function (x) { return dev('fokapocs', { ph: supply, pole: x }); }); }

  // Üresen induló új terv: főelosztó kapcsok és túlfeszültség-levezető, bekötetlenül (Szilveszter, 2026-12-28: a levezető alapból legyen benne)
  ET.NEW_PLAN = {
    meta: { supply: '1F' }, cabinet: { rows: 2, modules: 12, mount: 'Falon kívüli', ip: 'IP40' },
    rows: [terminals('1F').concat(dev('spd', { cls: 'T1+T2', poles: '1P+N' })), []]
  };

  // A készülékek a helyükön vannak, vezeték nélkül: a bekötést a felhasználó csinálja meg pontról pontra
  ET.TEMPLATES = [
    {
      id: 'lakas1f', name: 'Lakás 1F', desc: '3×12 modul · 2 FI · 8 kör',
      meta: { supply: '1F', mainFuse: 32, simultaneity: 0.5 },
      cabinet: { rows: 3, modules: 12, mount: 'Falon kívüli', ip: 'IP40' },
      rows: [
        terminals('1F').concat(dev('fokapcsolo', { poles: '2P', In: 40 }), dev('spd', { cls: 'T1+T2', poles: '1P+N' })),
        [dev('fi', { poles: '2P', In: 40, idn: 30, rtype: 'A' }),
          mcb('B', 10, c('Világítás nappali, konyha', 'vilagitas', 'L1', 1.5, 15, 0.4)),
          mcb('B', 10, c('Világítás szobák, fürdő', 'vilagitas', 'L1', 1.5, 18, 0.4)),
          mcb('B', 16, c('Konyha dugalj', 'dugalj', 'L1', 2.5, 12, 2)),
          mcb('B', 16, c('Nappali, szobák dugalj', 'dugalj', 'L1', 2.5, 20, 1.5)),
          mcb('B', 16, c('Fürdő dugalj', 'furdo', 'L1', 2.5, 10, 2))],
        [dev('fi', { poles: '2P', In: 40, idn: 30, rtype: 'A' }),
          mcb('B', 16, c('Bojler', 'bojler', 'L1', 2.5, 10, 2)),
          mcb('C', 16, c('Klíma', 'klima', 'L1', 2.5, 15, 1.2)),
          mcb('B', 16, c('Mosógép', 'dugalj', 'L1', 2.5, 12, 2)),
          dev('csengotrafo', { v: '8/12 V' })]
      ]
    },
    {
      id: 'haz3f', name: 'Családi ház 3F', desc: '4×24 modul · 4 FI · 14 kör',
      meta: { supply: '3F', mainFuse: 32, simultaneity: 0.4 },
      cabinet: { rows: 4, modules: 24, mount: 'Süllyesztett', ip: 'IP40' },
      rows: [
        terminals('3F').concat(dev('fokapcsolo', { poles: '4P', In: 40 }), dev('spd', { cls: 'T1+T2', poles: '3P+N' })),
        [dev('fazisjelzo'),
          dev('fi', { poles: '4P', In: 40, idn: 30, rtype: 'A' }),
          mcb('B', 10, c('Világítás földszint', 'vilagitas', 'L1', 1.5, 20, 0.5)),
          mcb('B', 10, c('Világítás emelet', 'vilagitas', 'L2', 1.5, 25, 0.5)),
          mcb('B', 10, c('Kültéri világítás', 'kulter', 'L3', 1.5, 30, 0.3)),
          mcb('B', 16, c('Konyha dugalj 1', 'dugalj', 'L1', 2.5, 15, 2.5))],
        [dev('fi', { poles: '4P', In: 40, idn: 30, rtype: 'A' }),
          mcb('B', 16, c('Konyha dugalj 2', 'dugalj', 'L2', 2.5, 15, 2)),
          mcb('B', 16, c('Nappali dugalj', 'dugalj', 'L3', 2.5, 20, 1.5)),
          mcb('B', 16, c('Szobák dugalj', 'dugalj', 'L1', 2.5, 25, 1.5)),
          mcb('B', 16, c('Fürdő dugalj', 'furdo', 'L2', 2.5, 18, 2)),
          mcb('B', 16, c('Kerti dugalj', 'kulter', 'L3', 2.5, 25, 1.5)),
          mcb('B', 16, c('Tűzhely', 'tuzhely', '3F', 2.5, 15, 7.5), '3P')],
        [dev('fi', { poles: '4P', In: 40, idn: 30, rtype: 'A' }),
          mcb('B', 16, c('Bojler', 'bojler', 'L1', 2.5, 12, 2)),
          mcb('C', 16, c('Klíma', 'klima', 'L2', 2.5, 20, 2.5)),
          mcb('B', 16, c('Mosógép, szárító', 'dugalj', 'L3', 2.5, 15, 2.5)),
          dev('csengotrafo', { v: '8/12 V' }),
          dev('fi', { poles: '4P', In: 40, idn: 30, rtype: 'B' }),
          mcb('C', 16, c('EV-töltő', 'ev', '3F', 6, 20, 11), '3P')]
      ]
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
