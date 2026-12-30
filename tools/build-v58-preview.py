import base64,json,re,pathlib,sys
root=pathlib.Path(__file__).resolve().parent.parent
project=json.loads((pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else root/'tests/fixtures/vill-bim-001.json').read_text())
project=project.get('project',project)
html=(root/'index.html').read_text()
html=html.replace('<title>Elosztótervező</title>','<title>Wirelumo v58 – próbaverzió</title>')
html=re.sub(r'<link rel="(?:manifest|apple-touch-icon)"[^>]*>','',html)
html=html.replace('href="icons/icon.svg"','href="data:image/svg+xml;base64,'+base64.b64encode((root/'icons/icon.svg').read_bytes()).decode()+'"')
html=html.replace('<link rel="stylesheet" href="css/app.css">','<style>\n'+(root/'css/app.css').read_text()+'\n</style>')
# The offline preview has its own storage namespace, and no service-worker registration.
def inline(m):
    path=m.group(1); js=(root/path).read_text()
    if path=='js/app.js':
        js=js.replace("if (!HOST && 'serviceWorker' in navigator", "if (false && !HOST && 'serviceWorker' in navigator")
        seed=json.dumps(project,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
        js=js.replace('  route();\n})();','  var demo = '+seed+';\n  if (!index.some(function (x) { return x.id === demo.id; })) importProject(demo, true);\n  if (!location.hash) location.hash = "#/p/" + demo.id + "/lakas";\n  route();\n})();')
        assert 'var demo = ' in js
    js=re.sub(r"(['\"])et\.",r'\1wirelumo-v58-preview.et.',js)
    js=re.sub(r'</script',r'<\\/script',js,flags=re.I)
    return '<script>\n'+js+'\n</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
html=html.replace('<body>','<body>\n<!-- Wirelumo v58: helyi, önálló próbaverzió; nem éles rendszer. Külön böngészőtároló. -->')
out=pathlib.Path(sys.argv[2] if len(sys.argv)>2 else 'Wirelumo-v58-probaverzio.html');out.write_text(html);print(out.resolve(),out.stat().st_size)
