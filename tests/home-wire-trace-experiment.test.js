const { traceWirePaths } = require("../js/home-wire-trace-experiment.js");
const assert = require("node:assert/strict");
const home = { pipes: [
  { id: "p1", a: "board", b: "junction" },
  { id: "p2", a: "junction", b: "lamp" },
  { id: "p3", a: "junction", b: "socket" },
  { id: "p4", a: "isolated", b: "other" }
] };
const out = traceWirePaths(home, [
  { id: "lighting", boardNode: "board", wireCount: 3, targets: [{ id: "L1", node: "lamp" }] },
  { id: "socket", boardNode: "board", wireCount: 3, targets: [{ id: "S1", node: "socket" }, { id: "lost", node: "nowhere" }] }
]);
assert.deepEqual(out.circuits[0].routes[0].pipes, ["p1", "p2"]);
assert.deepEqual(out.circuits[1].unreachable, ["lost"]);
assert.equal(out.pipeUse.p1.lighting, 3);
assert.equal(out.pipeUse.p1.socket, 3);
assert.deepEqual(traceWirePaths(home, [{ id: "x", boardNode: "board", targets: [{ node: "board" }] }]).circuits[0].routes[0].pipes, []);
console.log("Wire path experiment tests passed");
