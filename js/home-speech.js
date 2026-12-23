/* Lakástervező – bediktált vagy beírt szöveg értelmezése. Nincs benne képernyőkezelés, hálózat sem kell hozzá (tests/home.test.js).

   ET.readSpeech(szöveg) = { rooms: [szoba], questions: [kérdés], places }     A tervet (p) nem ismeri és nem módosítja.

   szoba  = a js/home.js fejlécében leírt adatmodell (ET.newRoom, ET.newOpening), saját azonosítókkal. Ami nem hangzott el vagy
            nem biztos, az null (a hiányzó név üres szöveg), és mindegyikhez tartozik kérdés.
   kérdés = { code, room, items, key, text, options, from, to, quote }, a szövegbeli hely szerint sorban
     code:    'hianyzik'     nem hangzott el; az adat null
              'ketertelmu'   többféleképpen érthető, vagy nem biztos, hogy ide tartozik; az adat null
              'ellentmondas' két különböző érték hangzott el ugyanarra; az adat null
              'hihetetlen'   az érték bekerült, de kívül esik az ET.DICT_LIMITS határain, vagy nem fér el a falon, illetve a belmagasságban
              'nemertett'    ezt a szövegrészt a program nem használta fel; key null, items üres
     room:    a szoba azonosítója, vagy null, ha a szövegrész egyik szobához sem tartozik
     items:   azoknak a szobáknak, falaknak vagy nyílásoknak az azonosítója, amelyeknek a key mezőjére a kérdés vonatkozik. A válasz
              mindegyikbe bekerül: téglalapnál a szoba hosszához két fal tartozik.
     key:     'name' | 'height' | 'walls' (nincs meg a szoba alakja, walls üres) | 'len' | 'turn' | 'wall' | 'left' | 'width' | 'sill' | 'type'
     text:    a kérdés magyarul
     options: [{ value: a key mezőbe írható érték, text }]; üres, ha nincs mit felajánlani. Csak ajánlat, a felhasználó dönt.
     from, to, quote: a szövegrész kezdete, vége (szöveg.slice(from, to)) és maga a szövegrész; hiányzó adatnál a szoba vagy a nyílás neve

   places = { a szoba vagy a nyílás azonosítója: { from, to } }: a neve hol van a szövegben

   Javítás: a felhasználó válasza egy kérdésre (ET.speechFix, ET.shiftFixes, ET.applyFixes). A szöveg minden változáskor újraértelmeződik, új
   azonosítókkal, ezért a javítás a szövegbeli helyéhez kötődik, nem azonosítóhoz:
     { key, place: a szoba vagy a nyílás helye a szövegben (null: azt a részt törölték), opening: nyílásé-e, walls: a falak sorszáma 0-tól,
       code, quote: a megválaszolt kérdésé, value: az érték, 'wall' kulcsnál a fal sorszáma 0-tól, 'walls' kulcsnál [hossz, szélesség] }

   Hogyan érti:
   - Téglalapnál az első szám az 1. és 3. fal, a második a 2. és 4. fal. Nyílásnál a „120x150” szélesség × magasság.
   - „öt húsz”, „5 m 20”, „5:20” = 5,20 m. Az „öt öt” 5,05 m és 5,50 m is lehet, ezért kérdez.
   - Mértékegység nélkül a tizedestört méter. Az egész szám az, ami az ET.DICT_LIMITS szerint lehetséges („kilencven széles” = 90 cm);
     ha méterben és centiben is lehetséges, kérdez.
   - A nyílás helye csak a bal saroktól mérve biztos. Jobb saroktól vagy oldal nélkül mondva kérdez, a kiszámolt helyeket felajánlva. */
(function (root) {
  'use strict';
  var ET = root.ET, LIM = ET.DICT_LIMITS;

  // ---------- Szavak ----------
  var ACCENTS = { á: 'a', é: 'e', í: 'i', ó: 'o', ö: 'o', ő: 'o', ú: 'u', ü: 'u', ű: 'u', õ: 'o', û: 'u' };
  function set(s) { var o = Object.create(null); s.split(' ').forEach(function (w) { o[w] = true; }); return o; }
  // Kisbetűs, ékezet nélküli alak, változatlan hosszal, hogy a helyek az eredeti szövegre is igazak legyenek
  function fold(text) {
    return text.split('').map(function (c) { var l = c.toLowerCase(); if (l.length !== 1) l = c; return ACCENTS[l] || l; }).join('');
  }
  // Szavak, számok és írásjelek: { v, from, to, glued: szóköz nélkül követi az előzőt }
  function split(text) {
    var re = /\d+(?:[.,]\d+)*|[a-z\u0300-\u036f]+|\n|[^\s]/g, s = fold(text), out = [], m;
    function add(v, from, to) { out.push({ v: v, raw: text.slice(from, to), from: from, to: to, glued: out.length > 0 && out[out.length - 1].to === from }); }
    while ((m = re.exec(s))) {
      var w = m[0].replace(/[\u0300-\u036f]/g, '') || m[0], two = w === m[0] && !numberWord(w) && TOGETHER.exec(w), at = m.index;
      if (two && numberWord(two[2])) { add(two[1], at, at += two[1].length); w = two[2]; } // „kettőhetven”
      add(w, at, re.lastIndex);
    }
    return out;
  }

  var DIGIT = { egy: 1, ket: 2, ketto: 2, harom: 3, negy: 4, ot: 5, hat: 6, het: 7, nyolc: 8, kilenc: 9 };
  var TENS = { tizen: 10, tiz: 10, huszon: 20, husz: 20, harminc: 30, negyven: 40, otven: 50, hatvan: 60, hetven: 70, nyolcvan: 80, kilencven: 90 };
  var D = '(ketto|egy|ket|harom|negy|ot|hat|het|nyolc|kilenc)';
  var NUMBER = new RegExp('^(?:' + D + '?(ezer))?(?:' + D + '?(szaz))?(tizen|tiz|huszon|husz|harminc|negyven|otven|hatvan|hetven|nyolcvan|kilencven)?' + D + '?$');
  var TOGETHER = new RegExp('^' + D + '((?:tiz|husz|harminc|negyven|otven|hatvan|hetven|nyolcvan|kilencven).*)$');
  function plainNumber(w) {
    if (w === 'nulla') return 0;
    var m = w && NUMBER.exec(w); if (!m) return null;
    if (/^(tizen|huszon)$/.test(m[5]) && !m[6] || /^(tiz|husz)$/.test(m[5]) && m[6]) return null;
    return (m[2] ? (DIGIT[m[1]] || 1) * 1000 : 0) + (m[4] ? (DIGIT[m[3]] || 1) * 100 : 0) + (TENS[m[5]] || 0) + (DIGIT[m[6]] || 0);
  }
  // Rag: 'x' = szor/szer, 'ra' = -ra/-re, 'es' = -as/-es/-os, 'vel', 'far' = ami mást jelenthet (-tól, -ig, -nál)
  function ending(w) {
    return /^sz[eo]r$/.test(w) ? 'x' : /^(ra|re)$/.test(w) ? 'ra' : /^(s|as|es|os)$/.test(w) ? 'es' : /^([a-z]{1,2}[ae]l)$/.test(w) && !/^n[ae]l$/.test(w) ? 'vel' : /^(ig|tol|nal|nel|hoz|hez|bol)$/.test(w) ? 'far' : /^(t|et|nyi)$/.test(w) ? '' : null;
  }
  var WITH = [[/eggyel$/, 'egy'], [/neggyel$/, 'negy'], [/kettovel$/, 'ketto'], [/harommal$/, 'harom'], [/ottel$/, 'ot'], [/hattal$/, 'hat'], [/hettel$/, 'het'], [/nyolccal$/, 'nyolc'], [/kilenccel$/, 'kilenc'],
    [/tizzel$/, 'tiz'], [/hus(sz|zsz)al$/, 'husz'], [/harminccal$/, 'harminc'], [/vennel$/, 'ven'], [/vannal$/, 'van'], [/szazzal$/, 'szaz']];
  // Számnév raggal együtt: { n, end }
  function numberWord(w) {
    var n = plainNumber(w), m; if (n !== null) return { n: n, end: null };
    if ((m = /^(.+?)(sz[eo]r|ra|re)$/.exec(w)) && (n = plainNumber(m[1])) !== null) return { n: n, end: ending(m[2]) };
    if ((m = /^(.+)[aeo]s$/.exec(w))) {
      n = plainNumber(m[1].replace(/harm$/, 'harom').replace(/kett$/, 'ketto')); if (n !== null) return { n: n, end: 'es' };
    }
    for (var i = 0; i < WITH.length; i++) if (WITH[i][0].test(w) && (n = plainNumber(w.replace(WITH[i][0], WITH[i][1]))) !== null) return { n: n, end: 'vel' };
    return null;
  }
  var ORDINAL = { elso: 1, masodik: 2, harmadik: 3, negyedik: 4, otodik: 5, hatodik: 6, hetedik: 7, nyolcadik: 8, kilencedik: 9, tizedik: 10, tizenegyedik: 11, tizenkettedik: 12, utolso: 'last' };

  var OPENING = /^[a-z]*(ajto|ablak|atjaro)(nyilas)?(t|k|kat|ja|val|vel|n|on)?$/;
  var WALL = /^fal(on|ra|ba|ban|nal|a|an)?$/;
  var ROOM = set(ET.ROOM_WORDS.join(' ')), ROOM_PART = set('nagy kis kicsi nagyobbik kisebbik gyerek vendeg elo szuloi amerikai konyhas also felso emeleti foldszinti');
  var FILLER = set('a az van vannak ez ezt itt ott legyen lesz meret merete meretei meretu meretek alaku alapu teglalap negyzet fordul fordulok fordulunk fordulva fordulas tovabb jon kovetkezik most akkor na szoval ugye pedig annak ennek melynek amelynek aminek kesz bejarati belteri');
  var BREAK = set('es valamint meg majd aztan utana illetve');
  var ABOUT = set('kb korulbelul nagyjabol cirka olyan talan majdnem nem vagy');
  var NOT_NAME = set('nem hanem bocsanat javitom vagyis azaz vagy kb korulbelul nagyjabol talan majdnem');
  var STAR = /^(sz[eo]r|szoroz(va|d|zuk)|per|[x×*/])$/, END = /^[.;!?\n…]$/, NTH_ROOM = /^(szoba(ja|ban)?|helyiseg)$/;
  var BESIDE = set('fele felol mellett melletti iranyaba kozott kozti kozotti');

  // ---------- Számok és hosszak ----------
  function reader(text) {
    var W = split(text), out = [];
    function v(i) { return W[i] ? W[i].v : ''; }
    function punct(i) { return !W[i] || !/^[a-z0-9]/.test(v(i)); }
    // rag a szám vagy a mértékegység után: „-szor”, „90es”; külön szóként csak a szorzás
    function tail(i, r) {
      var at = v(i) === '-' && W[i].glued ? i + 1 : i, e = W[at] && W[at].glued ? ending(v(at)) : null;
      if (e === null && /^[aoö]s$|^es$/.test(v(i)) && !/é/i.test(W[i].raw) && OPENING.test(v(i + 1))) { e = 'es'; at = i; }
      if (e !== null) { r.end = e || null; r.next = at + 1; }
      return r;
    }
    // Egy szám: { n, str: a számjegyei, digits, end, next }
    function number(i) {
      var w = v(i), r, k, more;
      if (/^\d/.test(w)) {
        if (/[.,].*[.,]/.test(w) || w.length > 9) return null;
        return tail(i + 1, { n: Number(w.replace(',', '.')), str: w, end: null, next: i + 1 });
      }
      if (!W[i] || /^hát$/i.test(W[i].raw)) return null;
      r = numberWord(w); k = i + 1;
      // külön írt számnév: „hetven öt”, „két száz hetven”
      for (var joined = w; (!r || !r.end) && W[k] && !punct(k) && !W[k].glued && (r || /^(tizen|huszon)$/.test(w)); k++) {
        more = numberWord(v(k)) && numberWord(joined += v(k)); if (!more) break; r = more;
      }
      return r && { n: r.n, str: String(r.n), word: true, end: r.end, next: k };
    }
    function unit(i) {
      var m = /^(?:(m|cm|mm|dm)|(meter|centimeter|centi|millimeter|milimeter|milli|mili|decimeter|deci)(.*))$/.exec(v(i)), e = null; if (!m) return null;
      if (m[3]) { e = ending(m[3].replace(/^nyire$/, 're').replace(/^esen$/, 'es')); if (e === null) return null; }
      var mm = { m: 1000, d: 100, c: 10 }[(m[1] || m[2])[0]] || 1; if (/^m(m|il)/.test(m[1] || m[2])) mm = 1;
      return tail(i + 1, { mm: mm, end: e || null, next: i + 1 });
    }
    // Terület, nem hossz: „20 m2”, „20 négyzetméter”. A vége, vagy 0
    function area(i) { return /^(nm|negyzetmeter.*)$/.test(v(i)) ? i + 1 : v(i) === 'm' && W[i + 1] && W[i + 1].glued && /^[2²]$/.test(v(i + 1)) ? i + 2 : 0; }
    // „egy 90 széles ajtó”, „egy 90x210-es ajtó”: a számok után a nyílás neve jön
    function opensAfter(i) {
      while (W[i] && (STAR.test(v(i)) || /^(szeles|magas|hosszu|-|[aeo]s)$/.test(v(i)) || number(i) || unit(i))) i++;
      return OPENING.test(v(i));
    }
    function half(i) { var m = v(i) === 'es' && /^fel(szer|re|es)?$/.exec(v(i + 1)); return m ? { end: m[1] ? ending(m[1]) : null, next: i + 2 } : null; }
    // „3. fal”, „kettes szoba”: { n, next: a főnév helye }
    function ordinal(i) {
      var n = ORDINAL[v(i)], num, k = i + 1, mark = true;
      if (!n) {
        num = number(i); if (!num || !Number.isInteger(num.n) || num.n < 1 || num.n > 12 || num.end && num.end !== 'es') return null;
        n = num.n; k = num.next; mark = num.end === 'es';
        if (/^\d/.test(v(i)) && v(k) === '.') { // „3x4. Szoba”: itt mondatvég a pont
          if (STAR.test(v(i - 1)) || W[k + 1] && /^[A-ZÁÉÍÓÖŐÚÜŰ]/.test(W[k + 1].raw) && i && !END.test(v(i - 1))) return null;
          k++; mark = true;
        }
        if (v(k) === '-' && /^d?ik$/.test(v(k + 1))) { k += 2; mark = true; }
      }
      return WALL.test(v(k)) || mark && NTH_ROOM.test(v(k)) ? { n: n, next: k, wall: WALL.test(v(k)) } : ORDINAL[v(i)] ? { n: n, next: k } : null;
    }
    // Hossz: { mm: [lehetséges értékek] } vagy { n: szám mértékegység nélkül }; doubt: nem biztos; end: rag
    function length(i) {
      var w = v(i), h, u, t, tu, x, m, r, a, noun = false;
      if ((m = /^(mas)?fel(szer|re|es)?$/.exec(w))) h = { n: m[1] ? 1.5 : 0.5, str: '0,5', end: m[2] ? ending(m[2]) : null, next: i + 1 };
      else if (ordinal(i)) return null;
      else h = number(i);
      if (!h || area(h.next)) return null;
      if (w === 'egy' && !h.end && (x = number(h.next)) && x.n >= 100 && x.n < 1000) return null; // „egy 120x150-es ablak”
      if (/^(egesz|vesszo|pont)$/.test(v(h.next)) && Number.isInteger(h.n) && !h.end) {
        t = number(h.next + 1); m = h.next + 1;
        if (t && Number.isInteger(t.n)) {
          m = t.next; a = t.str;
          if (a === '0' && (x = number(m)) && x.str.length === 1 && !t.end) { a = '0' + x.str; t = x; m = x.next; }
          var part = /^(tized|szazad|ezred)(del|dal|es|os|re|ra)?$/.exec(v(m)), size = a.length;
          if (part) { size = { tized: 1, szazad: 2, ezred: 3 }[part[1]]; m++; if (a.length > size) return null; t = { end: part[2] ? ending(part[2]) || 'vel' : t.end }; }
          h = { n: h.n + Number(a) / Math.pow(10, size), str: '0,', end: t.end, next: m };
        } else h = { n: h.n, str: '0,', end: null, next: m };
      } else if (!h.end && (x = half(h.next))) h = { n: h.n + 0.5, str: '0,', end: x.end, next: x.next };

      u = h.end ? null : unit(h.next); r = { from: W[i].from, next: h.next, end: h.end };
      if (!u) r.n = h.n; else { r.unit = u.mm; r.mm = [h.n * u.mm]; r.next = u.next; r.end = u.end; }
      // Méter után a centi: „5 méter 20”, „öt húsz”, „5:20”
      if (/^\d+$/.test(h.str) && !r.end && (u ? u.mm === 1000 : h.n <= 20)) {
        if (u && (x = half(r.next))) { r.mm = [h.n * 1000 + 500]; r.next = x.next; r.end = x.end; return done(r); }
        m = r.next; if (!u && v(m) === ':' && W[m].glued && W[m + 1] && W[m + 1].glued && /^\d\d$/.test(v(m + 1))) m++;
        t = ordinal(m) ? null : number(m);
        if (t && t.str === '0' && !t.end && (x = number(t.next)) && x.str.length === 1) { t = x; t.str = '0' + x.str; }
        if (t && /^\d{1,3}$/.test(t.str) && !/^(egesz|vesszo|pont)$/.test(v(t.next)) && !(t.str.length === 1 && !t.end && OPENING.test(v(t.next)))) {
          a = h.n * 1000; var c = t.n; m = t.next; if (!t.end && (x = half(m))) { c += 0.5; m = x.next; t.end = x.end; }
          tu = t.end ? null : unit(m);
          if (!tu || tu.mm < 1000) {
            var after = tu ? tu.next : m; // „egy kilencven széles ajtó”: 1,90 m, vagy egy 90-es
            noun = w === 'egy' && !u && opensAfter(after); if (noun && tu) return null;
            if (tu) { r.mm = [a + c * tu.mm]; r.doubt = !u; } // „öt húsz centi”
            else if (t.str.length === 1) r.mm = t.n ? [a + c * 10, a + c * 100] : [a];
            else { r.mm = [a + (t.str.length === 2 ? c * 10 : c)]; r.doubt = t.str.length === 3; r.loose = true; if (u && t.end === 'es' && OPENING.test(v(m))) r.doubt = true; }
            if (noun) r.mm.push(c * 10);
            delete r.n; r.unit = 1000; r.next = tu ? tu.next : m; r.end = tu ? tu.end : t.end;
          }
        }
      }
      return done(r);
    }
    function done(r) {
      r.k = 'L'; r.to = W[r.next - 1].to; if (r.mm) r.mm = r.mm.map(Math.round);
      if (r.end === 'far') r.doubt = true;
      return r;
    }

    // ---------- A szöveg elemei ----------
    /* k: 'L' hossz, 'S' több hossz szorzással (parts), 'K' melyik méret (key; adj: a szám után áll), 'P' honnan mérve (key, side), 'O' nyílás, 'W' fal,
          'N' szoba neve, 'NEW' új szoba, 'T' sarok iránya, 'M' falanként, 'MID' / 'E' középen / melyik széle, 'C' vessző, 'B' kötőszó, 'D' mondatvég, 'X' nem értett, '*' szorzás */
    function push(k, i, next, more) {
      var o = { k: k, from: W[i].from, to: W[next - 1].to }; for (var x in more) o[x] = more[x];
      out.push(o); return next;
    }
    function roomWord(w) {
      if (ROOM[w]) return { how: '' };
      var m = /^(.+?)(ja|je|ban|ben|nak|nek|ba|be|bol|val|vel|i|hoz|ra|t|s|n)$/.exec(w);
      return m && ROOM[m[1]] ? { how: /^j/.test(m[2]) ? '' : /^(ban|ben|nak|nek)$/.test(m[2]) ? 'ref' : 'other' } : null;
    }
    function step(i) {
      var w = v(i), n = v(i + 1), r, k, m;
      if (END.test(w)) return push('D', i, i + 1);
      if (w === '-' && W[i].glued && W[i + 1] && W[i + 1].glued) return i + 1;
      if (STAR.test(w)) return push('*', i, i + 1);
      if (/^[,:()–—"„”'-]$/.test(w)) return push('C', i, i + 1);
      if ((r = ordinal(i))) {
        if (r.wall) return push('W', i, r.next + 1, { n: r.n, bare: v(r.next) === 'fal' });
        return push('X', i, r.next, { word: true, rank: true });
      }
      if (w === 'egy' && !punct(i + 1) && !area(i + 1) && !number(i + 1) && !unit(i + 1) && !half(i + 1) && !/^(egesz|vesszo|pont|sz[eo]r|szorozva|x)$/.test(n)) return push('B', i, i + 1);
      if ((r = length(i))) { r.plain = !!r.n && Number.isInteger(r.n) && !r.end; out.push(r); return r.next; }
      if (w === 'egy') return push('B', i, i + 1); // „egy kilencven centis ajtó”
      if ((r = number(i)) && area(r.next)) return push('X', i, area(r.next));
      if (OPENING.test(w)) return push('O', i, i + 1, { type: OPENING.exec(w)[1] });
      if (/^nyilas(t)?$/.test(w)) return push('O', i, i + 1, { type: null });
      if (/^(kovetkezo|uj)$/.test(w) && /^(szoba|helyiseg)$/.test(n)) return push('NEW', i, i + 2);
      if (/^(bal|jobb)$/.test(w)) {
        k = /^(also|felso)$/.test(n) ? i + 2 : i + 1; m = { side: w };
        if (/^(saroktol|sarkatol|oldaltol|oldalatol|szeltol|szeletol)$/.test(v(k))) return push('P', i, k + 1, { key: 'left', side: w });
        if (/^szel(e|eig)?$/.test(v(k))) return push('E', i, k + 1, m);
      }
      if ((m = /^(bal|jobb)(rol|oldaltol|tol)$/.exec(w))) return push('P', i, i + 1, { key: 'left', side: m[1] });
      if (/^(saroktol|sarkatol)$/.test(w)) return push('P', i, i + 1, { key: 'left', side: null });
      if (/^(padlotol|foldtol|padloszinttol)$/.test(w)) return push('P', i, i + 1, { key: 'sill' });
      if (/^kozepen$/.test(w)) return push('MID', i, i + 1);
      if (/^kozepe(ig)?$/.test(w)) return push('E', i, i + 1, { side: 'mid' });
      if (/^(bal|jobb)ra$/.test(w)) return push('T', i, i + 1, { turn: w.slice(0, -2) });
      if (/^falankent$|^fala[ik]$/.test(w)) return push('M', i, i + 1);
      if (w === 'l' && /^alak(u|ban)?$/.test(v(n === '-' ? i + 2 : i + 1))) return push('SHAPE', i, n === '-' ? i + 3 : i + 2);
      if (/^(parapet|mellved)/.test(w)) return push('K', i, /^magassag/.test(n) ? i + 2 : i + 1, { key: 'sill' });
      if (w === 'bel' && /^magassag/.test(n)) return push('K', i, i + 2, { key: 'room' });
      if (/^belmagassag/.test(w)) return push('K', i, i + 1, { key: 'room' });
      if (/^magassag/.test(w)) return push('K', i, i + 1, { key: 'height' });
      if (/^szelesseg/.test(w)) return push('K', i, i + 1, { key: 'width' });
      if (/^hossz(a|usag.*|al)?$/.test(w)) return push('K', i, i + 1, { key: 'len' });
      if ((m = /^(magas|szeles|hosszu)$/.exec(w))) return push('K', i, i + 1, { key: { magas: 'height', szeles: 'width', hosszu: 'len' }[m[1]], adj: true });
      if (WALL.test(w)) {
        if (w === 'fal' || w === 'fala') return i + 1;
        // „a szemközti falon”: a fal nem azonosítható, a jelző is a kérdésbe kerül
        for (k = i; out.length && out[out.length - 1].k === 'X' && out[out.length - 1].word; k--) out.pop();
        r = push('W', i, i + 1, { n: null }); if (k < i) out[out.length - 1].from = W[k].from; return r;
      }
      if (ROOM_PART[w] && roomWord(n)) { for (k = i + 1; ROOM_PART[v(k)]; k++); r = roomWord(v(k)); return push('N', i, k + 1, { how: r.how, generic: false }); }
      if ((r = roomWord(w))) return push('N', i, i + 1, { how: r.how, generic: /^(szoba|helyiseg)/.test(w) });
      if (/^hát$/i.test(W[i].raw) || FILLER[w]) return i + 1;
      if (BREAK[w]) return push('B', i, i + 1);
      return push('X', i, i + 1, { word: /^[a-z]/.test(w), about: ABOUT[w], v: w });
    }
    for (var i = 0; i < W.length;) i = step(i);
    return out;
  }

  // ---------- Szorzás, név, bizonytalan szám ----------
  function group(list) {
    var out = [], i, t, last;
    for (i = 0; i < list.length; i++) {
      t = list[i]; last = out[out.length - 1];
      if (t.k === 'L' && last && last.k === 'X' && last.about) {
        var before = out[out.length - 2];
        out.pop(); t.from = last.from; t.doubt = true;
        // „négy vagy öt méter”: mindkettő ajánlat
        if (last.v === 'vagy' && before && before.k === 'L') { out.pop(); t.from = before.from; t.alt = before; if (before.n !== undefined && t.unit) { before.mm = [before.n * t.unit]; delete before.n; } }
      }
      if (t.k === 'X' && t.word && last && last.k === 'L' && last.plain && last.n !== undefined && !t.rank) last.doubt = true; // „5 arasz”
      if (t.k === 'X' && /^korul$/.test(t.v) && last && last.k === 'L') { last.doubt = true; last.to = t.to; continue; } // „5 méter körül”
      out.push(t);
    }
    list = out; out = [];
    function star(k) { while (list[k] && list[k].k === 'C') k++; return list[k] && list[k].k === '*' ? k : -1; }
    for (i = 0; i < list.length; i++) {
      t = list[i];
      if (t.k === 'L') {
        for (var parts = [t], at = i, k; ;) {
          k = parts[parts.length - 1].end === 'x' ? at : star(at + 1); if (k < 0) break;
          for (k++; list[k] && list[k].k === 'C'; k++);
          if (!list[k] || list[k].k !== 'L') break;
          at = k; parts.push(list[k]);
        }
        if (parts.length > 1) {
          last = parts[parts.length - 1]; // „90 x 210 cm”: a mértékegység mindegyikre vonatkozik
          if (last.unit && !last.loose) parts.forEach(function (p) { if (p.n !== undefined && Number.isInteger(p.n)) { p.mm = [p.n * last.unit]; delete p.n; } });
          out.push({ k: 'S', parts: parts, from: t.from, to: last.to, end: last.end }); i = at; continue;
        }
        if (t.end === 'x') { t.k = 'X'; }
      }
      if (t.k === '*') { if (out.length && out[out.length - 1].k === 'K' && list[i + 1] && list[i + 1].k === 'L') t.k = 'B'; else t.k = 'X'; }
      last = out[out.length - 1];
      if (t.k === 'N' && last && last.k === 'N' && last.generic && t.from - last.to > 1) { // „az első szoba a nappali”
        out.pop(); if (out.length && out[out.length - 1].rank) out.pop();
        last = out[out.length - 1];
      }
      if (t.k === 'N' && last && last.k === 'N' && t.how !== 'other' && last.how === '') { last.to = t.to; last.how = t.how; last.generic = false; continue; } // „konyha étkező”
      out.push(t);
    }
    // „ajtó a konyha felé”, „a nappali és a konyha között”: nem új szoba
    out.forEach(function (n, i) {
      if (n.k !== 'N') return;
      for (var k = i + 1; out[k] && /^[BN]$/.test(out[k].k); k++);
      if (n.how === 'other' || out[k] && out[k].k === 'X' && BESIDE[out[k].v]) { n.k = 'X'; n.beside = true; }
    });
    return out;
  }

  // ---------- Melyik szám melyik mérethez tartozik ----------
  /* Az egymás melletti számok és megnevezések láncot adnak („90 széles 210 magas”, „hossza 5 szélessége 4”). Ha ugyanannyi a szám, mint a megnevezés,
     egyféleképpen párosíthatók. Különben a „széles”, „magas”, „hosszú” az előtte álló számé; a többi kérdés. Eredmény: { k: 'I', key, side, len } */
  function bind(list) {
    var gone = [];
    function isKey(t) { return t && (t.k === 'K' || t.k === 'P') && !t.used; }
    function isLen(t) { return t && t.k === 'L' && !t.used; }
    function fits(a, b) { var key = isKey(a) ? a : b, len = isKey(a) ? b : a; return isKey(key) && isLen(len) && !(len.end === 'ra' && key.k !== 'P'); }
    function pair(key, len, doubt, all) {
      key.used = len.used = true;
      var o = { k: 'I', key: key.key, side: key.side, len: len, from: Math.min(key.from, len.from), to: Math.max(key.to, len.to), doubt: doubt, all: all };
      if (all) all.forEach(function (l) { o.from = Math.min(o.from, l.from); o.to = Math.max(o.to, l.to); });
      key.item = o; return o;
    }
    list.forEach(function (t, i) {
      if (t.k !== 'P') return;
      var near = [list[i - 1], list[i + 1]].filter(function (l) { return isLen(l) && l.end === 'ra'; });
      if (near.length === 1) pair(t, near[0]);
    });
    for (var i = 0; i < list.length; i++) {
      if (!isKey(list[i]) && !isLen(list[i])) continue;
      var c = [list[i]]; while (fits(list[i], list[i + 1])) c.push(list[++i]);
      if (c.length < 2) continue;
      var keys = c.filter(isKey), lens = c.filter(isLen);
      if (keys.length === lens.length) { for (var k = 0; k < c.length; k += 2) pair(isKey(c[k]) ? c[k] : c[k + 1], isKey(c[k]) ? c[k + 1] : c[k]); continue; }
      if (lens.length > keys.length && keys.every(function (x) { return x.adj; })) { keys.forEach(function (x, j) { pair(x, lens[j]); }); continue; }
      keys.forEach(function (x) { var at = c.indexOf(x), all = [c[at - 1], c[at + 1]].filter(Boolean); pair(x, all[0], true, all); });
      lens.forEach(function (l) { l.used = true; });
    }
    // vesszővel elválasztva: „belmagasság, 2,70”, „kilencven, széles”
    list.forEach(function (t, i) {
      if (!isKey(t)) return;
      var near = [i - 1, i + 1].map(function (c) { var l = list[c] && list[c].k === 'C' && list[2 * c - i]; return isLen(l) && fits(t, l) ? l : null; }).filter(Boolean);
      if (near.length) { pair(t, near[0], near.length > 1, near.length > 1 ? near : null); near.forEach(function (l) { l.used = true; }); }
    });
    list.forEach(function (t, i) {
      if (t.item) gone.push(t.item); else if (t.used) return; else if (isKey(t)) { t.k = 'X'; gone.push(t); } else gone.push(t);
      // „4 x 3 méter 90 széles ajtó”: a 90 nem biztos, hogy a szoba méretéhez tartozik
      var next = list[i + 1], end = t.k === 'S' && t.parts[t.parts.length - 1];
      if (end && next && (next.k === 'K' && next.adj && !next.item || next.k === 'O' && t.end === 'es' && end.loose)) end.doubt = true;
    });
    return gone;
  }

  // ---------- Szobák és nyílások ----------
  // Egy adat egy elhangzott értéke. all: ha több szám is szóba jön
  function entry(e) { return { len: e.len || e, doubt: e.doubt, all: e.all, side: e.side, from: e.from, to: e.to }; }
  function build(list, text) {
    var rooms = [], room = null, op = null, live = false; // live: a mostani nyílás ebben a mondatban van
    // „első fal 5 méter”, „első fal hossza 5 méter”
    var ev = [];
    for (var q = 0; q < list.length; q++) {
      var t = list[q], nx = list[q + 1];
      if (t.k === 'W' && t.bare && nx && (nx.k === 'L' && nx.end !== 'ra' || nx.k === 'I' && nx.key === 'len')) {
        ev.push({ k: 'WL', n: t.n, wall: t, len: nx.k === 'I' ? nx.len : nx, doubt: nx.doubt, all: nx.all, from: t.from, to: nx.to }); q++;
      } else ev.push(t);
    }
    function kind(i) { return ev[i] ? ev[i].k : 'D'; }
    function left(e) { e.left = true; e.room = room; }
    function sized(r) { return !!(r.size.length || r.len.length || r.width.length || r.walls.length || r.loose.length); }
    function newRoom(i, name, from, to, doubt) {
      room = { name: name, from: from, to: to, doubt: doubt, size: [], len: [], width: [], height: [], walls: [], loose: [], ops: [], byWall: false, shape: null };
      for (var k = i; k < ev.length && !/^(N|NEW|O)$/.test(ev[k].k); k++) if (/^(T|M|WL)$/.test(ev[k].k)) room.byWall = true;
      rooms.push(room); op = null; live = false;
    }
    function newOp(o) {
      op = { type: o.type, from: o.from, to: o.to, wall: [], left: [], width: [], height: [], sill: [], loose: [], edge: null };
      o.op = op; room.ops.push(op); live = true;
    }
    function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

    // Melyik adata lenne a nyílásnak
    function field(i) {
      var e = ev[i];
      return e.k === 'W' ? 'wall' : e.k === 'I' ? (/^(width|height|left|sill)$/.test(e.key) ? e.key : null) : e.k === 'S' ? 'width' : e.k === 'MID' || e.k === 'E' ? 'left' :
        e.k === 'L' ? (e.end === 'ra' ? 'left' : e.end === 'es' && kind(i + 1) === 'O' ? 'width' : null) : null;
    }
    // Az adat a később megnevezett nyílásé-e: „a második falon 90 széles ablak”
    function ahead(i) {
      var e = ev[i], key = field(i), j = i + 1, near = true; if (!key || !room) return;
      for (; j < ev.length && ev[j].k !== 'O'; j++) { if (/^(D|N|NEW)$/.test(ev[j].k)) return; if (/^[CB]$/.test(ev[j].k)) near = false; }
      if (!ev[j] || ev[j].op) return;
      var next = j === i + 1, edge = /^[CBD]$/.test(kind(i - 1));
      if (op && live) {
        if (op[key].length || near && edge) newOp(ev[j]);
        else if (next && key === 'width') e.doubt = true; // „ajtó az első falon 90 széles ablak”
        return;
      }
      if (key === 'height' && !room.height.length) {
        for (j = i - 1; /^[CB]$/.test(kind(j)); j--); // „Nappali 5x4, 2,70 magas, ajtó…”: a szobáé; „2,10 magas, 90 széles ajtó”: nem biztos
        e.toRoom = true; if (near || !/^[NSIL]$/.test(kind(j)) || live) e.doubt = true; return;
      }
      if (e.k === 'S' && !sized(room)) { e.toRoom = true; return; }
      if (key === 'width' && e.k === 'I' && !room.size.length && !room.walls.length && !room.width.length && (room.len.length || !near)) { e.toRoom = true; if (next) e.doubt = true; return; }
      newOp(ev[j]);
    }
    // Ismeretlen szavak: lehetnek-e szobanév. Igaz, ha felhasználta őket
    function naming(i) {
      var k = i, bad = false, j, after, start = kind(i - 1), comma;
      for (; kind(k) === 'X' && ev[k].word && !ev[k].beside; k++) if (NOT_NAME[ev[k].v]) bad = true;
      if (k === i || bad || k - i > 4) return 0;
      var edge = i === 0 || /^(D|NEW)$/.test(start), name = upper(text.slice(ev[i].from, ev[k - 1].to));
      if (kind(k) === 'N' && (edge || start === 'C' || ev[k - 1].rank)) { ev[k].from = ev[i].from; ev[k].generic = false; return k - i; }
      comma = kind(k) === 'C'; j = comma ? k + 1 : k; after = ev[j]; if (!after) return 0;
      if (room && !sized(room)) return 0;
      var data = after.k === 'S' || after.k === 'WL' || after.k === 'M' || after.k === 'I' && /^(len|room)$/.test(after.key) || after.k === 'L' && kind(j + 1) === 'T' ||
        !op && (after.k === 'L' && after.end !== 'ra' || after.k === 'I' && /^(width|height)$/.test(after.key));
      if (edge ? !data : after.k !== 'S' || op && !op.width.length) return 0;
      newRoom(j, name, ev[i].from, ev[k - 1].to, edge ? !!(op && !op.width.length) : start !== 'C');
      return k - i;
    }

    for (var i = 0; i < ev.length; i++) {
      var e = ev[i], n;
      if (e.k === 'D') { live = false; continue; }
      if (e.k === 'C' || e.k === 'B') continue;
      if (e.k === 'NEW') { room = op = null; live = false; e.used = true; continue; }
      if (e.k === 'X') {
        n = naming(i); if (n) { i += n - 1; continue; }
        left(e); continue;
      }
      if (e.k === 'N') {
        var label = upper(text.slice(e.from, e.to)), same = rooms.filter(function (r) { return fold(label).indexOf(fold(r.name)) === 0 && r.name; });
        if (e.how === 'ref' && same.length === 1) { room = same[0]; op = null; live = false; continue; }
        if (e.generic && room && (e.how === 'ref' || !sized(room) || !/^[SL]$|^WL$/.test(kind(i + 1)) && !(kind(i + 1) === 'C' && /^(S|L|WL)$/.test(kind(i + 2))) && !(kind(i + 1) === 'I' && ev[i + 1].key === 'len'))) { op = null; live = false; continue; }
        if (room && kind(i + 1) === 'O' && e.how !== 'ref') { left(e); continue; } // „konyha ajtó”: a konyha ajtaja, vagy a konyhában egy ajtó
        if (e.how === 'ref') label = label.slice(0, -3).replace(/á$/, 'a').replace(/é$/, 'e');
        n = ev[i + 1]; // „Háló 2, 4x3”
        if (n && n.k === 'L' && n.plain && n.n < 10 && kind(i + 2) === 'C' && kind(i + 3) === 'S') { label = upper(text.slice(e.from, n.to)); e.to = n.to; i++; }
        newRoom(i + 1, label, e.from, e.to); continue;
      }
      if (!room && (e.k === 'S' || e.k === 'I' && /^(len|width)$/.test(e.key))) newRoom(i, '', e.from, e.to);
      if (!room) { left(e); continue; }
      ahead(i);
      if (e.k === 'O') { if (!e.op) newOp(e); live = true; continue; }
      var to = e.toRoom ? null : op;
      if (e.k === 'SHAPE') room.shape = e;
      else if (e.k === 'M') { if (to) left(e); }
      else if (e.k === 'T') {
        n = room.walls[room.walls.length - 1];
        if (room.byWall && n && !n.turn && (!to || kind(i + 1) !== 'X')) { n.turn = e.turn; n.to = Math.max(n.to, e.to); } else left(e);
      } else if (e.k === 'WL' && (!to || !live || to.wall.length)) {
        if (!room.byWall || e.n === 'last') { left(e); continue; }
        while (room.walls.length < e.n) room.walls.push({ len: [], turn: null, from: e.from, to: e.to });
        room.walls[e.n - 1].len.push(entry(e)); room.walls[e.n - 1].from = e.from; room.walls[e.n - 1].to = e.to;
      } else if (e.k === 'WL') { to.wall.push(e.wall); to.loose.push(e.len); }
      else if (e.k === 'W') {
        // „5 méter az első fal”
        if (!to && e.bare && e.n === room.walls.length) continue;
        if (to) to.wall.push(e); else left(e);
      } else if (e.k === 'MID') { if (to) to.left.push({ mid: true, from: e.from, to: e.to }); else left(e); }
      else if (e.k === 'E') { if (to) { if (e.side !== 'bal') to.edge = e; } else left(e); }
      else if (e.k === 'S') {
        if (to) {
          if (e.parts.length > 2) { left(e); continue; }
          n = !sized(room); // „Nappali, ablak az első falon, 5x4”: a szobáé is lehet
          ['width', 'height'].forEach(function (key, k) { var x = entry(e.parts[k]); x.doubt = n; to[key].push(x); });
        } else if (room.byWall || e.parts.length > 3) left(e); else room.size.push(e);
      } else if (e.k === 'I') {
        if (e.key === 'room') room.height.push(entry(e));
        else if (e.key === 'len') { if (to && sized(room)) left(e); else if (room.byWall) room.walls.push({ len: [entry(e)], turn: null, from: e.from, to: e.to }); else room.len.push(entry(e)); }
        else if (to) { if (e.key === 'sill' && to.type !== 'ablak') left(e); else to[e.key].push(entry(e)); }
        else if (e.key === 'height') room.height.push(entry(e));
        else if (e.key === 'width' && !room.byWall) room.width.push(entry(e));
        else left(e);
      } else if (e.k === 'L') {
        if (to) {
          if (e.end === 'ra') to.left.push({ len: e, side: null, from: e.from, to: e.to });
          else if (e.end === 'es') to.width.push(entry(e));
          else if (e.plain && e.n > 1 && e.n < 10 && kind(i + 1) === 'O') left(e); // „két ablak”
          else to.loose.push(e);
        } else if (room.byWall && e.end !== 'ra') room.walls.push({ len: [entry(e)], turn: null, from: e.from, to: e.to });
        else room.loose.push(e);
      }
    }
    return { rooms: rooms, left: ev };
  }

  // ---------- Értékek és kérdések ----------
  function metres(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ',') + ' m'; }
  function uniq(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }
  function inside(lim) { return function (mm) { return mm >= lim.min && mm <= lim.max; }; }
  // A hossz lehetséges értékei a határok ismeretében: { all, sure }
  function values(len, lim) {
    var ok = inside(lim), n = len.n, all, good, extra = [];
    if (len.alt) extra = values(len.alt, lim).all;
    if (len.mm) all = len.mm;
    else if (!Number.isInteger(n)) all = n < 10 || ok(n * 1000) || !ok(n * 10) ? [n * 1000] : [n * 10];
    // fal: két számjegynél a tizedesvessző is elmaradhatott („52” = 5,2 m)
    else if (lim === LIM.wall && n >= 10 && n < 100) all = [n * 1000, n * 100, n * 10].filter(ok);
    // „parapet 1”, „a bal saroktól 2”: méter és centi is lehet
    else if (n && n < 10 && lim.min < 10) all = [n * 1000, n * 10];
    else { all = [n * 1000, n * 10].concat(n >= 1000 ? [n] : []); good = all.filter(ok); all = good.length ? good : [n * 1000]; }
    all = all.map(Math.round); good = all.filter(ok);
    if (all.length > 1 && good.length && !(n && n < 10)) all = good;
    all = uniq(all);
    return { all: uniq(extra.concat(all)), sure: all.length === 1 && !len.doubt };
  }

  function answer(built, text) {
    var questions = [], models;
    function ask(code, room, items, key, message, options, at) {
      questions.push({ code: code, room: room ? room.id : null, items: items, key: key, text: message, options: options, from: at.from, to: at.to, quote: text.slice(at.from, at.to) });
    }
    function lengths(list) { return uniq(list).map(function (mm) { return { value: mm, text: metres(mm) }; }); }
    /* Egy méret az elhangzott adatokból: az érték, vagy null. what: { room, items, key, name: kérdéshez, at: hiánynál, lim, why } */
    function measure(entries, w) {
      if (!entries.length) { ask('hianyzik', w.room, w.items, w.key, w.name + ': nem hangzott el.', [], w.at); return null; }
      var found = entries.map(function (e) {
        var got = (e.all || [e.len]).map(function (l) { return values(l, w.lim); });
        return { all: uniq([].concat.apply([], got.map(function (g) { return g.all; }))), sure: !e.doubt && got.length === 1 && got[0].sure };
      });
      var all = uniq([].concat.apply([], found.map(function (f) { return f.all; }))), at = { from: Math.min.apply(null, entries.map(function (e) { return e.from; })), to: Math.max.apply(null, entries.map(function (e) { return e.to; })) };
      if (entries.length > 1 && all.length > 1) { ask('ellentmondas', w.room, w.items, w.key, w.name + ': több különböző érték hangzott el. Melyik a jó?', lengths(all), at); return null; }
      if (!found.some(function (f) { return f.sure; })) { ask('ketertelmu', w.room, w.items, w.key, w.name + ': nem egyértelmű. Melyik a jó?', lengths(all), at); return null; }
      var mm = all[0], ok = inside(w.lim);
      if (!ok(mm)) {
        ask('hihetetlen', w.room, w.items, w.key, w.name + ': ' + metres(mm) + '. ' + (w.why || 'Biztosan ennyi?'),
          lengths((mm >= (w.key === 'sill' || w.key === 'left' ? 0 : 1) ? [mm] : []).concat((w.lim.min < 10 ? [mm / 10] : [mm / 10, mm / 100, mm * 10, mm * 100]).filter(function (x) { return x && x % 10 === 0 && ok(x); }))), at);
      }
      return mm;
    }
    // A még hiányzó sarokirányok. Összezáró szobánál a jobbos sarkok száma néggyel több; ha ebből egyféleképpen adódik, azt ajánlja fel, egy kérdésben
    function turns(m, room) {
      var none = [], sum = 0, name = { jobb: 'jobbra', bal: 'balra' };
      room.walls.forEach(function (w, i) { if (w.turn) sum += w.turn === 'jobb' ? 1 : -1; else none.push(i); });
      var one = room.walls.length > 3 && Math.abs(4 - sum) === none.length ? (4 > sum ? 'jobb' : 'bal') : null;
      if (!none.length) return;
      (one ? [none] : none.map(function (i) { return [i]; })).forEach(function (g) {
        ask('hianyzik', m, g.map(function (i) { return m.walls[i].id; }), 'turn', g.map(function (i) { return i + 1 + '.'; }).join(', ') + ' fal vége: jobbra vagy balra fordul?',
          (one ? [one] : ['jobb', 'bal']).map(function (d) { return { value: d, text: name[d] }; }), room.walls[g[0]]);
      });
    }
    function roomModel(r) {
      var L = LIM.wall, rect = r.size.length || r.len.length || r.width.length, loose = r.loose, sides, m, k;
      function part(k) { return r.size.filter(function (s) { return s.parts[k]; }).map(function (s) { return entry(s.parts[k]); }); }
      if (r.shape && rect) { r.shape.instead = true; rect = false; }
      if (!rect && !r.shape && !r.walls.length && loose.length === 2) { // „öt húsz, négy tíz” – szorzás nélkül csak ajánlat
        sides = loose.map(function (l) { return [{ len: l, doubt: true, from: l.from, to: l.to }]; }); loose = []; rect = true;
      } else if (rect) sides = [part(0).concat(r.len), part(1).concat(r.width)];
      loose.forEach(function (l) { l.left = true; l.room = r; });
      m = ET.newRoom({ name: r.name, walls: rect ? ET.rectWalls(null, null) : r.walls.map(function (w) { return { turn: w.turn }; }) });
      r.model = m;
      if (!r.name) ask('hianyzik', m, [m.id], 'name', 'Mi a szoba neve?', [], r);
      else if (r.doubt) ask('ketertelmu', m, [m.id], 'name', '„' + r.name + '”: ez egy új szoba neve?', [{ value: r.name, text: r.name }], r);
      if (r.shape && !m.walls.length) ask('ketertelmu', m, [m.id], 'walls', 'Az L alakú szobát falanként add meg: hossz, aztán jobbra vagy balra fordul.', [], { from: Math.min(r.shape.from, (r.size[0] || r.shape).from), to: Math.max(r.shape.to, (r.size[0] || r.shape).to) });
      else if (rect) ['hossza', 'szélessége'].forEach(function (name, i) {
        k = [m.walls[i], m.walls[i + 2]]; k[0].len = k[1].len = measure(sides[i], { room: m, items: [k[0].id, k[1].id], key: 'len', name: 'A szoba ' + name, at: r, lim: L }) || null;
      });
      else {
        r.walls.forEach(function (w, i) { m.walls[i].len = measure(w.len, { room: m, items: [m.walls[i].id], key: 'len', name: i + 1 + '. fal hossza', at: w, lim: L }) || null; });
        turns(m, r);
        if (m.walls.length < 4) ask('hianyzik', m, [m.id], 'walls', m.walls.length ? 'Legalább négy fal kell a szobához.' : 'A szoba mérete nem hangzott el.', [], r);
      }
      // „5 x 4 x 2,70”: a harmadik szám csak ajánlat
      k = r.height.length ? [] : part(2).map(function (e) { e.doubt = true; return e; });
      if (r.height.length) part(2).forEach(function (e) { e.len.left = true; e.len.room = r; built.left.push(e.len); });
      m.height = measure(r.height.concat(k), { room: m, items: [m.id], key: 'height', name: 'Belmagasság', at: r, lim: LIM.height }) || null;
      r.ops.forEach(function (o) { opening(m, r, o); });
      return m;
    }
    function opening(m, r, o) {
      var name = o.type ? ET.OPENINGS[o.type].name : 'Nyílás', x = ET.newOpening(m, { type: o.type }), top = Math.min(m.height || LIM.height.max, LIM.height.max), wall = null, i;
      m.openings.push(x);
      function what(key, label, lim, why) { return { room: m, items: [x.id], key: key, name: name + ', ' + label, at: o, lim: lim, why: why }; }
      if (!o.type) ask('ketertelmu', m, [x.id], 'type', 'Milyen nyílás ez?', Object.keys(ET.OPENINGS).map(function (k) { return { value: k, text: ET.OPENINGS[k].name }; }), o);
      // melyik fal
      var options = m.walls.map(function (w, i) { return { value: w.id, text: i + 1 + '. fal' }; }), said = uniq(o.wall.map(function (w) { return w.n === 'last' && m.walls.length > 3 ? m.walls.length : w.n; }));
      if (!said.length) ask('hianyzik', m, [x.id], 'wall', name + ': melyik falon van?', options, o);
      else if (said.length > 1) ask('ellentmondas', m, [x.id], 'wall', name + ': több fal is elhangzott. Melyiken van?', options.filter(function (_, i) { return said.indexOf(i + 1) >= 0; }), { from: o.wall[0].from, to: o.wall[o.wall.length - 1].to });
      else if (!m.walls[said[0] - 1]) ask('ketertelmu', m, [x.id], 'wall', name + ': melyik falon van?', options, o.wall[0]);
      else { wall = m.walls[said[0] - 1]; x.wall = wall.id; }
      // méretek
      if (o.loose.length === 1 && !o.width.length) o.width.push({ len: o.loose[0], doubt: true, from: o.loose[0].from, to: o.loose[0].to });
      else o.loose.forEach(function (l) { l.left = true; l.room = r; built.left.push(l); });
      x.width = measure(o.width, what('width', 'szélesség', LIM.width)) || null;
      x.height = measure(o.height, what('height', 'magasság', { min: 1, max: top }, 'Ez nem fér el a belmagasságban. Biztosan ennyi?')) || null;
      if (o.type === 'ablak') x.sill = measure(o.sill, what('sill', 'parapet', { min: 0, max: Math.max(top - (x.height || 0), 0) }, 'Ez nem fér el a belmagasságban. Biztosan ennyi?'));
      // helye a falon
      var len = wall && wall.len, room = { min: 0, max: len ? Math.max(len - (x.width || 0), 0) : LIM.wall.max }, why = len ? 'Így a nyílás nem fér el a falon. Biztosan ennyi?' : '';
      var odd = o.left.filter(function (e) { return e.mid || e.side !== 'bal' || o.edge; });
      if (!odd.length) { x.left = measure(o.left, what('left', 'távolság a bal saroktól', room, why)); return; }
      var offers = [];
      o.left.forEach(function (e) {
        if (e.mid) { if (len && x.width) offers.push((len - x.width) / 2); return; }
        (e.all || [e.len]).forEach(function (l) { values(l, room).all.forEach(function (mm) {
          if (o.edge) { if (x.width && e.side === 'bal') offers.push(mm - (o.edge.side === 'mid' ? x.width / 2 : x.width)); return; }
          if (e.side !== 'jobb') offers.push(mm);
          if (len && x.width) offers.push(len - mm - x.width);
          if (len && e.side === 'jobb') offers.push(len - mm);
        }); });
      });
      i = { from: Math.min.apply(null, o.left.concat(o.edge || []).map(function (e) { return e.from; })), to: Math.max.apply(null, o.left.concat(o.edge || []).map(function (e) { return e.to; })) };
      ask('ketertelmu', m, [x.id], 'left', name + ': milyen messze van a fal bal sarkától a nyílás bal széle?', lengths(offers.map(Math.round).filter(inside(room))), i);
    }

    models = built.rooms.map(roomModel);
    var places = {};
    built.rooms.forEach(function (r) {
      places[r.model.id] = { from: r.from, to: r.to };
      r.ops.forEach(function (o, i) { places[r.model.openings[i].id] = { from: o.from, to: o.to }; });
    });
    // Ami kimaradt, egybefüggő szövegrészenként
    var spare = uniq(built.left).filter(function (e) { return e.left || !/^[CBD]$/.test(e.k); }).sort(function (a, b) { return a.from - b.from; }), run = null;
    var stops = built.left.filter(function (e) { return e.k === 'D' || e.k === 'C'; });
    function flush() { if (run) ask('nemertett', run.room && run.room.model, [], null, 'Ezt nem értettem: „' + text.slice(run.from, run.to) + '”', [], run); run = null; }
    spare.forEach(function (e) {
      if (!e.left) { flush(); return; }
      if (run && (run.room !== e.room || stops.some(function (s) { return s.from >= run.to && s.to <= e.from; }))) flush();
      if (run) run.to = Math.max(run.to, e.to); else run = { from: e.from, to: e.to, room: e.room };
    });
    flush();
    questions = questions.map(function (q, i) { return { q: q, i: i }; }).sort(function (a, b) { return a.q.from - b.q.from || a.i - b.i; }).map(function (x) { return x.q; });
    return { rooms: models, questions: questions, places: places };
  }

  ET.readSpeech = function (input) {
    var text = String(input === undefined || input === null ? '' : input);
    return answer(build(bind(group(reader(text))), text), text);
  };

  // ---------- Javítások ----------
  // Amire a kérdés vagy a javítás vonatkozik: { room: a szoba sorszáma, opening: a nyílásé vagy -1, walls: a falak sorszáma }
  function target(said, q) {
    var room = said.rooms.map(function (r) { return r.id; }).indexOf(q.room), r = said.rooms[room];
    function at(list) { return list.map(function (x, i) { return q.items.indexOf(x.id) >= 0 ? i : -1; }).filter(function (i) { return i >= 0; }); }
    var op = at(r.openings); return { room: room, opening: op.length ? op[0] : -1, walls: at(r.walls) };
  }
  function owner(said, fix) {
    var got = null; if (!fix.place) return null;
    said.rooms.forEach(function (r, room) {
      (fix.opening ? r.openings : [r]).forEach(function (x, i) {
        var p = said.places[x.id]; if (!got && p.from < fix.place.to && fix.place.from < p.to) got = { room: room, opening: fix.opening ? i : -1, walls: fix.walls };
      });
    });
    return got;
  }
  ET.speechFix = function (said, q, value) {
    var t = target(said, q), r = said.rooms[t.room], p = said.places[t.opening < 0 ? r.id : r.openings[t.opening].id];
    return { key: q.key, place: { from: p.from, to: p.to }, opening: t.opening >= 0, walls: t.walls, code: q.code, quote: q.quote, value: value };
  };
  // A szöveg egy szerkesztése után a javítások helye. caret: a kurzor helye az új szövegben, ebből biztos, hogy két egyforma rész közül melyik változott
  ET.shiftFixes = function (fixes, was, now, caret) {
    var tail = now.length - caret, s = 0, d = now.length - was.length;
    if (!(tail >= 0 && tail <= was.length && was.slice(was.length - tail) === now.slice(caret))) tail = 0;
    while (s < Math.min(was.length, now.length) - tail && was[s] === now[s]) s++;
    if (now.length - tail > s) while (tail < Math.min(was.length, now.length) - s && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++; // „nappali” helyett „Nappali”
    var e = was.length - tail;
    return fixes.map(function (f) {
      var x = ET.util.clone(f), p = x.place; if (!p) return x;
      p.from = p.from < s ? p.from : p.from >= e ? p.from + d : e + d; p.to = p.to <= s ? p.to : p.to >= e ? p.to + d : s;
      if (p.from >= p.to) x.place = null;
      return x;
    });
  };
  /* { rooms: a szobák a javításokkal, answers: kérdésenként a rá adott javítás vagy null, lost: javítások, amelyek a szöveg változása miatt nem érvényesek }.
     A javítás addig él, amíg ugyanarra a kérdésre felel. Ha a szöveg azóta mást mond, az új szöveg számít, a javítás a lost listába kerül. */
  ET.applyFixes = function (said, fixes) {
    var rooms = ET.util.clone(said.rooms), answers = said.questions.map(function () { return null; }), lost = [];
    fixes.slice().sort(function (a, b) { return (b.key === 'walls') - (a.key === 'walls'); }).forEach(function (f) {
      var t = owner(said, f), i = -1, r = t && rooms[t.room], o = t && (t.opening < 0 ? r : r.openings[t.opening]), now;
      if (t) said.questions.forEach(function (q, k) { if (q.key === f.key && JSON.stringify(target(said, q)) === JSON.stringify(t)) i = k; });
      var q = said.questions[i], list = t ? t.walls.map(function (w) { return r.walls[w]; }) : [], bad = !t || list.indexOf(undefined) >= 0 || f.key === 'wall' && !r.walls[f.value] ||
        f.key === 'walls' && said.rooms[t.room].walls.length > 0 && !!q; // az azóta elkezdett falakat nem írja felül
      if (!bad && q && q.code === f.code && (q.code === 'hianyzik' || q.quote === f.quote)) {
        answers[i] = f;
        if (f.key === 'walls') r.walls = ET.newRoom({ walls: ET.rectWalls(f.value[0], f.value[1]) }).walls;
        else if (f.key === 'wall') o.wall = r.walls[f.value].id;
        else (list.length ? list : [o]).forEach(function (x) { x[f.key] = f.value; });
        return;
      }
      if (!bad && !q) { // azóta a szövegben is elhangzott: ha ugyanaz, nincs mit jelezni
        now = f.key === 'walls' ? (ET.isRect(r) ? [r.walls[0].len, r.walls[1].len] : null) : f.key === 'wall' ? r.walls.map(function (w) { return w.id; }).indexOf(o.wall) : (list[0] || o)[f.key];
        if (JSON.stringify(now) === JSON.stringify(f.value)) return;
      }
      lost.push(f);
    });
    return { rooms: rooms, answers: answers, lost: lost };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
