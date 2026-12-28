/* Lakástervező – vezetékek a csőben a képernyőn: a cső lapjának része és a 3D felirat. A számítás: js/home-wire.js, a rajz és a lap többi része: js/home-ui.js.
   Minden CSS-osztálya és művelete hw- (hw) kezdetű.
   cs: a hozzáadáshoz kiválasztott, legutóbb használt keresztmetszet; nem része a tervnek, a böngészőben marad meg (et.wirecs). */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, cs = null;
  var SAY = { elfer: 'Elfér', szoros: 'Szoros', nem: 'Nem fér el' };

  function pick(v) { cs = v; ui.store.set('et.wirecs', v); }
  function percent(v) { return 'kb. ' + Math.round(v * 100) + '%'; }
  function pipeOf(p, s) { return (p.home.pipes || []).filter(function (c) { return c.id === s.pipe; })[0]; }
  function btn(act, v, text, label, cls) { return '<button type="button" class="' + (cls || '') + '" data-act="' + act + '"' + (v === '' ? '' : ' data-v="' + v + '"') + ' data-key="' + act + ':' + v + '"' + (label ? ' aria-label="' + label + '" title="' + label + '"' : '') + '>' + text + '</button>'; }

  // ---- A cső lapján ----
  /* Ahol a lap a rajz fölé nyílik (telefon, álló iPad), a tételek egy koppintásra nyílnak (s.hw), hogy a rajzból több látszódjon; a baj és az átvehető javaslat csukva is ott van */
  // len: a szakasz hossza, mm, vagy null
  function block(p, s, c, len) {
    var wide = H.broad(), open = wide || !!s.hw;
    var q = ET.pipeFill(c.size, c.wires), o = ET.wireOffer(p, c.id, H.calc(p)), text = ET.pipeText(c);
    return '<section class="hw" aria-label="Vezetékek a csőben">' + (wide ? '<div class="hw-top">' : '<button type="button" class="hw-top hw-fold" data-act="hwopen" data-key="act:hwopen" aria-expanded="' + open + '">') + '<b>' + (c.wires ? text.charAt(0).toUpperCase() + text.slice(1) : 'Vezetékek') + '</b>' + state(q) + (wide ? '</div>' : '</button>') + (q.state === 'nem' || q.state === 'meret' ? advice(q, c) : '') +
      (open ? (c.wires || []).map(function (w) { return line(s, w, len); }).join('') + adder() : '') + (open || o.state === 'uj' || o.state === 'valtozott' ? offer(o, open) : '') + '</section>';
  }
  function state(q) {
    if (q.state === 'ures') return '<span class="hw-none">nincs megadva</span>'; if (q.state === 'nincs') return '<span class="hw-none">erre a méretre nincs adat</span>'; if (q.state === 'meret') return '';
    return '<span class="hw-is hw-' + q.state + '">' + SAY[q.state] + '<small>' + (q.state === 'elfer' ? percent(q.low) : q.state === 'szoros' ? 'a felső határ ' + percent(q.high) + '-a' : '') + '</small></span>';
  }
  function advice(q, c) {
    var over = q.state === 'nem'; return '<div class="hw-tip' + (over ? ' hw-over' : '') + '"><span>' + (over ? '' : 'Nincs megadva a cső mérete. ') + ET.fillAdvice(q) + '</span>' + (q.to ? '<button type="button" class="btn" data-act="hpsize" data-v="' + q.to + '" data-key="act:hwsize">Legyen ' + ET.sizeWord(q.to) + '</button>' : '') + (over && (H.calc(ui.plan()).pipes[c.id] || []).length > 1 ? '<button type="button" class="btn" data-act="hwsplit" data-key="act:hwsplit">Második cső mellé</button>' : '') + '</div>';
  }
  function line(s, w, len) {
    var base = ui.plan().home.wtype; function metres(w) { return len === null ? '' : (Math.round(ET.withSpare(ui.plan().home, len * w.n) / 10) / 100).toFixed(2).replace('.', ',') + ' m'; } // ráhagyással
    var key = 'room:hw:' + w.cs, name = ET.csText(w.cs), bad = s.bad && s.bad[key];
    return '<div class="hw-line"><button type="button" class="hw-name" data-act="hwkind" data-v="' + w.cs + '" data-key="hwkind:' + w.cs + '" aria-expanded="' + (s.hwt === w.cs) + '" aria-label="' + name + ', fajtája"><b>' + name + '</b><small>' + [w.t || base || 'fajta?', metres(w)].filter(Boolean).join(' · ') + '</small></button><div class="hw-step">' + btn('hwless', w.cs, '−', name + ': eggyel kevesebb') +
      '<label class="hw-n lenf' + (bad !== undefined ? ' bad' : '') + '"><input data-key="' + key + '" inputmode="numeric" autocomplete="off" aria-label="Vezeték, ' + name + ', darab" value="' + ui.esc(bad !== undefined ? bad : w.n) + '"><i>db</i></label>' + btn('hwmore', w.cs, '+', name + ': eggyel több') + '</div>' + btn('hwdel', w.cs, ui.ic('trash', 'sm'), name + ' törlése', 'hw-del') + '</div>' + (s.hwt !== w.cs ? '' :
      '<label class="hw-type"><span>Fajtája</span><select data-key="room:hw:t:' + w.cs + '" aria-label="' + name + ', fajtája">' + root.HomeBox.typeList(w.t && base ? 'mint a többi: ' + base : 'nincs megadva').map(function (o) { return '<option value="' + ui.esc(o.v) + '"' + (o.v === (w.t || base || '') ? ' selected' : '') + '>' + ui.esc(o.t) + '</option>'; }).join('') + '</select></label>' +
      (w.t || base ? '<div class="seg hw-where" role="group" aria-label="Hol legyen ez a fajta">' + [['hwall', 'Mindenhol', !w.t], ['hwonly', 'Csak ennél', !!w.t]].map(function (o) { return '<button type="button" data-act="' + o[0] + '" data-v="' + w.cs + '" data-key="act:' + o[0] + '" aria-pressed="' + o[2] + '">' + o[1] + '</button>'; }).join('') + '</div>' : ''));
  }
  // Előbb a keresztmetszet (a legutóbbi már ki van választva), utána egy koppintás a darab
  function adder() {
    return '<div class="hw-add"><small>Hozzáadás, mm²</small><div class="hw-cs" role="radiogroup" aria-label="Keresztmetszet, mm²">' + ET.WIRE_SIZES.map(function (v) {
      return '<button type="button" role="radio" data-act="hwcs" data-v="' + v + '" data-key="hwcs:' + v + '" aria-checked="' + (v === cs) + '" aria-label="' + ET.csText(v) + '">' + String(v).replace('.', ',') + '</button>'; }).join('') + '</div><div class="hw-plus' + (cs === null ? ' hw-wait' : '') + '">' +
      [1, 3, 5].map(function (n) { return btn('hwadd', n, '+' + n + ' db', n + ' vezeték hozzáadása' + (cs === null ? '' : ', ' + ET.csText(cs))); }).join('') + '</div></div>';
  }
  function offer(o, open) {
    var html = '', to = o.wires ? ET.wireText(o.wires) : '', live = o.live && o.wires ? ' A kapcsolt és a játszószálakat még nem tudja, azokat te add hozzá.' : '';
    o.skip.forEach(function (k) { html += '<p>' + k.no + '. kör: ' + (k.cs ? 'a keresztmetszete (' + ET.csText(k.cs) + ') itt nem választható' : 'nincs megadva a keresztmetszete') + ', ezért nincs a javaslatban.</p>'; });
    if (o.state === 'egyezik') return live || html ? '<div class="hw-offer">' + (live ? '<p>Egyezik a körökből számolt javaslattal.' + live + '</p>' : '') + html + '</div>' : '';
    if (o.state === 'nincs') return html ? '<div class="hw-offer">' + html + '</div>' : '';
    if (o.state === 'valtozott') return '<div class="hw-offer hw-drift"><p><b>A javaslat átvétele óta megváltoztak a körök.</b> ' + (to ? 'Most ez a javaslat: ' + to + '.' : o.skip.length ? 'Most nincs mit javasolni.' : 'Most egyik kör sem megy át ezen a csövön.') + ' A megadott vezetékek nem változtak.' + live + '</p>' + html + '<div>' +
      (to ? btn('hwtake', '', 'Javaslat átvétele', '', 'btn') : '') + btn('hwkeep', '', 'Marad a mostani', '', 'btn') + '</div></div>';
    return '<div class="hw-offer' + (open ? '' : ' hw-slim') + '"><p><b>Javaslat a körökből: ' + to + '</b>' + (open ? ' Körönként fázis, nulla, föld' + (o.three ? ', háromfázisúnál 3 fázis' : '') + '.' : '') + live + '</p>' + html + '<div>' + btn('hwtake', '', 'Javaslat átvétele', '', 'btn') + '</div></div>';
  }

  // ---- 3D: a méret felirata mellett a darabszám; a js/home3d.js a csőfelirat jeleit (chips) írja ki, ezek közé kerül ----
  // Az erek a csőben, színnel (röntgen); csak amelyik csőben van megadott vezeték
  // plan, R: még nem elfogadott terv és a körei (az automatikus csövezés előnézete)
  function look3d(look, plan, R) {
    var p = plan || ui.plan(), list = (p.home.pipes || []).filter(function (c) { return c.wires; }), by = {}; if (!list.length) return look;
    list.forEach(function (c) { by[c.id] = [{ text: ET.wireTag({ wires: c.wires }), c: { color: ET.pipeFill(c.size, c.wires).state === 'nem' ? 'over' : 'vez' } }]; }); // a „vez” színű jel sima szöveg, a méret folytatása (css/app.css)
    function cores(id) { var c = list.filter(function (x) { return x.id === id; })[0]; return c ? ET.pipeCores(p, c, R || H.calc(p)).list.map(function (x) { return ET.coreLook(x.role); }) : []; }
    return {
      key: JSON.stringify([look && look.key, list.map(function (c) { return [c.id, c.size, c.wires, c.cores]; })]),
      pipe: function (id) { var k = look ? look.pipe(id) : { color: null, dim: false, chips: [] }; return { color: k.color, dim: k.dim, chips: k.chips && (by[id] || []).concat(k.chips) }; }, // null: a kiemelt körön kívül nincs felirat
      fit: function (id) { return look ? look.fit(id) : null; }, cores: cores
    };
  }

  // ---- Műveletek: egy koppintás egy visszavonás ----
  function change(s, fn) { s.bad = {}; s.why = {}; ui.commitOp(function (p) { return { ok: fn(p) }; }); ui.render(); }
  function click(act, el) {
    var s = ui.sheet(), v = Number(el.getAttribute('data-v')); if (!s || s.kind !== 'pipe') return;
    switch (act) {
      case 'hwopen': s.hw = !s.hw; ui.render(); break;
      case 'hwkind': s.hwt = s.hwt === v ? null : v; delete s.hwas; ui.render(); break;
      case 'hwall': case 'hwonly': { var one = wireOf(ui.plan(), s, v), only = act === 'hwonly', t = one && (one.t || ui.plan().home.wtype), back = s.hwas; if (!t || only === !!one.t) break; delete s.hwas; change(s, function (p) { return ET.chooseWireType(p.home, s.pipe, v, t, only, only ? back : undefined); }); break; }
      case 'hwcs': pick(v); ui.render(); break;
      case 'hwadd': if (cs === null) { H.hint('Előbb válaszd ki, hányas vezeték: 1,5, 2,5, 4, 6, 10 vagy 16 mm².'); break; } change(s, function (p) { return ET.addWires(p.home, s.pipe, cs, v); }); break;
      case 'hwmore': change(s, function (p) { return ET.addWires(p.home, s.pipe, v, 1); }); break;
      case 'hwless': case 'hwdel': { var pc = pipeOf(ui.plan(), s), had = ET.pulledCount(pc, v), w = pc.wires.filter(function (x) { return x.cs === v; })[0]; if (had && (act === 'hwdel' || w.n <= had)) { H.hint('Ebből ' + had + ' ér a húzott vezetékeké. Azokat a Húzott vezetékek listájában törölheted.'); break; } if (act === 'hwdel') { change(s, function (p) { return ET.setWires(p.home, s.pipe, v, 0); }); break; } } change(s, function (p) { return ET.addWires(p.home, s.pipe, v, -1); }); break;
      case 'hwsplit': change(s, function (p) { return ET.splitPipe(p, s.pipe) > 0; }); break;
      case 'hwtake': change(s, function (p) { return ET.takeOffer(p, s.pipe); }); break;
      case 'hwkeep': change(s, function (p) { return ET.keepWires(p, s.pipe); }); break;
    }
  }
  function wireOf(p, s, cs) { var c = pipeOf(p, s); return c && (c.wires || []).filter(function (w) { return w.cs === cs; })[0]; }
  // s.hwas: a lakás előző közös fajtája, amíg a lap nyitva van, hogy a „Csak ennél” visszaadhassa a többinek
  function choose(s, cs, v) {
    var home = ui.plan().home, w = wireOf(ui.plan(), s, cs), only = !!(w && w.t), was = home.wtype || null; if (!w) return; if (only) delete s.hwas; else s.hwas = was;
    change(s, function (p) { return ET.chooseWireType(p.home, s.pipe, cs, v, only); });
  }
  function field(s, key, v) {
    if (!s || s.kind !== 'pipe') return; if (key.indexOf('t:') === 0) { choose(s, Number(key.slice(2)), v); return; } var full = 'room:hw:' + key, t = v.trim(), n = /^\d+$/.test(t) ? Number(t) : t === '' ? 0 : NaN;
    if (n <= ET.WIRE_MAX) { change(s, function (p) { return ET.setWires(p.home, s.pipe, Number(key), n); }); return; }
    s.bad = s.bad || {}; s.why = s.why || {}; s.bad[full] = v; s.why[full] = 'A vezetékek darabszámát egész számmal írd, legfeljebb ' + ET.WIRE_MAX + '.'; ui.render();
  }

  root.HomeWires = { init: function (kit) { H = kit; ui = kit.ui; var v = ui.store.get('et.wirecs'); cs = ET.WIRE_SIZES.indexOf(v) < 0 ? null : v; }, block: block, look3d: look3d, click: click, field: field };
})(window);
