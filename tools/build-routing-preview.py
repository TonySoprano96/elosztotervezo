"""Offline single-file preview; no deployment, service worker or shared storage."""
import base64,re,pathlib,sys
root=pathlib.Path(__file__).resolve().parent.parent
html=(root/'index.html').read_text()
html=html.replace('<title>Elosztótervező</title>','<title>Wirelumo – Kivitelezésoptimalizálás (próba)</title>')
html=re.sub(r'<link rel="(?:manifest|apple-touch-icon)"[^>]*>','',html)
html=html.replace('href="icons/icon.svg"','href="data:image/svg+xml;base64,'+base64.b64encode((root/'icons/icon.svg').read_bytes()).decode()+'"')
html=html.replace('<link rel="stylesheet" href="css/app.css">','<style>\n'+(root/'css/app.css').read_text()+'\n</style>')
def inline(m):
    path=m.group(1); js=(root/path).read_text()
    if path=='js/app.js':
        js=js.replace("  var settings = readSettings(LS.get('et.settings'));", "  if (!LS.get('et.auto')) LS.set('et.auto', {v:8,optimize:true,star:true,via:'fal',light:'fal',fork:'doboz',join:true,pass:true});\n  var settings = readSettings(LS.get('et.settings'));")
        js=js.replace("if (!HOST && 'serviceWorker' in navigator","if (false && !HOST && 'serviceWorker' in navigator")
        seed="""  var demo = ET.newProject(settings, ET.TEMPLATES[0]); demo.id = 'routing-opt-demo-v4'; demo.home = ET.HOUSES[0].full(); demo.meta.customer = 'Wirelumo – próbaház v4 (közös főgerinc)'; demo.rows=[[],[]]; demo.wires=[]; demo.bars=[]; demo.busbars=[]; demo.cabinet.enclosure=null;
  if (!index.some(function (x) { return x.id === demo.id; })) importProject(demo, true);
  if (!location.hash || location.hash.indexOf('/routing-opt-demo/')>=0 || location.hash.indexOf('/routing-opt-demo-v2/')>=0 || location.hash.indexOf('/routing-opt-demo-v3/')>=0) location.hash = '#/p/' + demo.id + '/lakas';
  route();"""
        js=js.replace('  route();\n})();',seed+'\n})();')
        assert "routing-opt-demo" in js
    # Exact namespace separation from the ordinary app.
    js=re.sub(r"(['\"])et\.",r'\1wirelumo-opt-preview.et.',js)
    js=re.sub(r'</script',r'<\\/script',js,flags=re.I)
    return '<script>\n'+js+'\n</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
out=pathlib.Path(sys.argv[1]);out.write_text(html);print(out.resolve(),out.stat().st_size)
