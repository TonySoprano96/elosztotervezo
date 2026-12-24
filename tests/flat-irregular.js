// Próbalakás L alakú nappalival és 12 körrel a csövezés tesztjeihez (tests/home.test.js)
const FLAT = {"thick":100,"rooms":[
  {"id":"fu","name":"Szoba 1","height":2700,"level":0,"at":{"x":0,"y":0,"rot":0},"walls":[
  {"id":"fu1","len":2350,"turn":"jobb"},
  {"id":"fu2","len":1900,"turn":"jobb"},
  {"id":"fu3","len":2350,"turn":"jobb"},
  {"id":"fu4","len":1900,"turn":"jobb"}],"openings":[
  {"id":"o1","type":"ajto","wall":"fu2","left":400,"width":900,"height":2100,"hinge":"bal","swing":"be"},
  {"id":"o2","type":"ablak","wall":"fu1","left":700,"width":1100,"height":1500,"sill":900}]},
  {"id":"kb","name":"Szoba 2","height":2700,"level":0,"at":{"x":0,"y":2000,"rot":0},"walls":[
  {"id":"kb1","len":2350,"turn":"jobb"},
  {"id":"kb2","len":2800,"turn":"jobb"},
  {"id":"kb3","len":2350,"turn":"jobb"},
  {"id":"kb4","len":2800,"turn":"jobb"}],"openings":[
  {"id":"o3","type":"ajto","wall":"kb3","left":550,"width":1200,"height":2100,"hinge":"bal","swing":"be"},
  {"id":"o4","type":"ablak","wall":"kb4","left":1250,"width":700,"height":1500,"sill":900}]},
  {"id":"c","name":"Szoba 3","height":2700,"level":0,"at":{"x":3800,"y":0,"rot":0},"walls":[
  {"id":"c1","len":6000,"turn":"jobb"},
  {"id":"c2","len":3650,"turn":"jobb"},
  {"id":"c3","len":6000,"turn":"jobb"},
  {"id":"c4","len":3650,"turn":"jobb"}],"openings":[
  {"id":"o5","type":"ajto","wall":"c3","left":3950,"width":900,"height":2100,"hinge":"bal","swing":"be"},
  {"id":"o6","type":"ablak","wall":"c1","left":1000,"width":700,"height":1500,"sill":900},
  {"id":"o7","type":"ablak","wall":"c1","left":3800,"width":1400,"height":1500,"sill":900},
  {"id":"o8","type":"ablak","wall":"c2","left":700,"width":2150,"height":1500,"sill":900}]},
  {"id":"m","name":"Szoba 4","height":2700,"level":0,"at":{"x":2450,"y":0,"rot":0},"walls":[
  {"id":"m1","len":1250,"turn":"jobb"},
  {"id":"m2","len":3750,"turn":"bal"},
  {"id":"m3","len":6100,"turn":"jobb"},
  {"id":"m4","len":1050,"turn":"jobb"},
  {"id":"m5","len":2850,"turn":"bal"},
  {"id":"m6","len":2500,"turn":"jobb"},
  {"id":"m7","len":6950,"turn":"jobb"},
  {"id":"m8","len":2400,"turn":"jobb"},
  {"id":"m9","len":2450,"turn":"bal"},
  {"id":"m10","len":4900,"turn":"jobb"}],"openings":[
  {"id":"o9","type":"ablak","wall":"m8","left":750,"width":1000,"height":1500,"sill":900}]},
  {"id":"e","name":"Szoba 5","height":2700,"level":0,"at":{"x":7050,"y":4900,"rot":0},"walls":[
  {"id":"e1","len":2750,"turn":"jobb"},
  {"id":"e2","len":2400,"turn":"jobb"},
  {"id":"e3","len":2750,"turn":"jobb"},
  {"id":"e4","len":2400,"turn":"jobb"}],"openings":[
  {"id":"o10","type":"ajto","wall":"e4","left":850,"width":900,"height":2100,"hinge":"bal","swing":"be"},
  {"id":"o11","type":"ablak","wall":"e2","left":650,"width":1000,"height":1500,"sill":900}]},
  {"id":"a","name":"Szoba 6","height":2700,"level":0,"at":{"x":0,"y":7400,"rot":0},"walls":[
  {"id":"a1","len":5350,"turn":"jobb"},
  {"id":"a2","len":3750,"turn":"jobb"},
  {"id":"a3","len":5350,"turn":"jobb"},
  {"id":"a4","len":3750,"turn":"jobb"}],"openings":[
  {"id":"o12","type":"ajto","wall":"a1","left":3300,"width":1200,"height":2100,"hinge":"bal","swing":"be"},
  {"id":"o13","type":"ablak","wall":"a4","left":1800,"width":1100,"height":1500,"sill":900},
  {"id":"o14","type":"ablak","wall":"a3","left":1650,"width":2100,"height":1500,"sill":900}]}],"fittings":[
  {"id":"f1","kind":"eloszto","room":"e","name":"","circuit":null,"on":"fal","wall":"e3","at":1600,"height":1500},
  {"id":"f2","kind":"lampa","room":"fu","name":"","circuit":null,"on":"mennyezet","x":1300,"y":990},
  {"id":"f3","kind":"kapcsolo","room":"fu","name":"","circuit":null,"on":"fal","wall":"fu3","at":470,"height":1100},
  {"id":"f4","kind":"dugalj","room":"fu","name":"","circuit":null,"on":"fal","wall":"fu4","at":760,"height":300,"count":3},
  {"id":"f5","kind":"lampa","room":"kb","name":"","circuit":null,"on":"mennyezet","x":1300,"y":1320},
  {"id":"f6","kind":"kapcsolo","room":"kb","name":"","circuit":null,"on":"fal","wall":"kb2","at":2350,"height":1100},
  {"id":"f7","kind":"dugalj","room":"kb","name":"","circuit":null,"on":"fal","wall":"kb2","at":1320,"height":300,"count":3},
  {"id":"f8","kind":"lampa","room":"c","name":"","circuit":null,"on":"mennyezet","x":1850,"y":1680},
  {"id":"f9","kind":"lampa","room":"c","name":"","circuit":null,"on":"mennyezet","x":3970,"y":1680},
  {"id":"f10","kind":"kapcsolo","room":"c","name":"","circuit":null,"on":"fal","wall":"c3","at":3750,"height":1100},
  {"id":"f11","kind":"dugalj","room":"c","name":"","circuit":null,"on":"fal","wall":"c4","at":2010,"height":300,"count":3},
  {"id":"f12","kind":"dugalj","room":"c","name":"","circuit":null,"on":"fal","wall":"c3","at":2570,"height":300,"count":3},
  {"id":"f13","kind":"dugalj","room":"c","name":"","circuit":null,"on":"fal","wall":"c3","at":1100,"height":300,"count":3},
  {"id":"f14","kind":"lampa","room":"m","name":"","circuit":null,"on":"mennyezet","x":670,"y":1740},
  {"id":"f15","kind":"lampa","room":"m","name":"","circuit":null,"on":"mennyezet","x":-670,"y":6040},
  {"id":"f16","kind":"lampa","room":"m","name":"","circuit":null,"on":"mennyezet","x":1350,"y":5480},
  {"id":"f17","kind":"lampa","room":"m","name":"","circuit":null,"on":"mennyezet","x":3390,"y":5480},
  {"id":"f18","kind":"valto","room":"m","name":"","circuit":null,"on":"fal","wall":"m10","at":750,"height":1100},
  {"id":"f19","kind":"kereszt","room":"m","name":"","circuit":null,"on":"fal","wall":"m3","at":2680,"height":1100},
  {"id":"f20","kind":"kereszt","room":"m","name":"","circuit":null,"on":"fal","wall":"m7","at":4410,"height":1100},
  {"id":"f21","kind":"dugalj","room":"m","name":"","circuit":null,"on":"fal","wall":"m2","at":2100,"height":300,"count":3},
  {"id":"f22","kind":"dugalj","room":"m","name":"","circuit":null,"on":"fal","wall":"m3","at":560,"height":300,"count":3},
  {"id":"f23","kind":"dugalj","room":"m","name":"","circuit":null,"on":"fal","wall":"m3","at":4760,"height":300,"count":3},
  {"id":"f24","kind":"dugalj","room":"m","name":"","circuit":null,"on":"fal","wall":"m7","at":5650,"height":300,"count":3},
  {"id":"f25","kind":"dugalj","room":"m","name":"","circuit":null,"on":"fal","wall":"m7","at":4880,"height":300,"count":3},
  {"id":"f26","kind":"lampa","room":"e","name":"","circuit":null,"on":"mennyezet","x":1350,"y":1100},
  {"id":"f27","kind":"kapcsolo","room":"e","name":"","circuit":null,"on":"fal","wall":"e4","at":450,"height":1100},
  {"id":"f28","kind":"dugalj","room":"e","name":"","circuit":null,"on":"fal","wall":"e3","at":600,"height":300,"count":3},
  {"id":"f29","kind":"lampa","room":"a","name":"","circuit":null,"on":"mennyezet","x":2900,"y":1450},
  {"id":"f30","kind":"kapcsolo","room":"a","name":"","circuit":null,"on":"fal","wall":"a1","at":2540,"height":1100},
  {"id":"f31","kind":"dugalj","room":"a","name":"","circuit":null,"on":"fal","wall":"a4","at":1460,"height":300,"count":3},
  {"id":"f32","kind":"dugalj","room":"a","name":"","circuit":null,"on":"fal","wall":"a2","at":1950,"height":300,"count":3}]};
module.exports = () => JSON.parse(JSON.stringify(FLAT));
