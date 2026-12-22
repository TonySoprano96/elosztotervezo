/* Lakástervező – a „Lakás” fül képernyője. A közös segédeket (ui) az app.js adja át: { esc, ic }. */
(function (root) {
  'use strict';
  var ET = root.ET;

  function metres(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ',') + ' m'; }

  function roomRow(r, ui) {
    var parts = [r.height === null ? 'belmagasság hiányzik' : 'belmagasság ' + metres(r.height), r.walls.length + ' fal'];
    Object.keys(ET.OPENINGS).forEach(function (type) {
      var n = r.openings.filter(function (o) { return o.type === type; }).length;
      if (n) parts.push(n + ' ' + ET.OPENINGS[type].name.toLowerCase());
    });
    return '<li class="room"><b>' + ui.esc(r.name || 'Névtelen szoba') + '</b><span>' + ui.esc(parts.join(' · ')) + '</span></li>';
  }

  root.HomeUI = {
    tab: function (p, ui) {
      var rooms = p.home ? p.home.rooms : [];
      return '<section class="card home-card"><div class="h2">Lakás</div>' + (rooms.length
        ? '<ul class="rooms">' + rooms.map(function (r) { return roomRow(r, ui); }).join('') + '</ul>'
        : '<div class="empty-state home-empty">' + ui.ic('home') + '<b>Még nincs szoba ebben a tervben</b>' +
          '<span>Itt lesznek a lemért szobák: a falak, a belmagasság, az ajtók, az ablakok és az átjárók.</span></div>') + '</section>';
    }
  };
})(window);
