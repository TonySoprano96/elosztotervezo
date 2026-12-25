// Experimental electrical wire-path analysis, isolated from the app's existing files.
(function (root) {
  "use strict";
  function traceWirePaths(home, circuits) {
    const pipes = Array.isArray(home && home.pipes) ? home.pipes : [];
    const adjacency = new Map();
    for (const pipe of pipes) {
      if (!pipe || !pipe.id || !pipe.a || !pipe.b) continue;
      for (const [from, to] of [[pipe.a, pipe.b], [pipe.b, pipe.a]]) {
        if (!adjacency.has(from)) adjacency.set(from, []);
        adjacency.get(from).push({ pipeId: pipe.id, next: to });
      }
    }
    function route(start, target) {
      if (!start || !target) return null;
      if (start === target) return [];
      const queue = [start], seen = new Set([start]), prev = new Map();
      while (queue.length) {
        const node = queue.shift();
        for (const edge of adjacency.get(node) || []) {
          if (seen.has(edge.next)) continue;
          seen.add(edge.next);
          prev.set(edge.next, { node, pipeId: edge.pipeId });
          if (edge.next === target) {
            const result = [];
            let cursor = target;
            while (cursor !== start) {
              const step = prev.get(cursor);
              result.push(step.pipeId);
              cursor = step.node;
            }
            return result.reverse();
          }
          queue.push(edge.next);
        }
      }
      return null;
    }
    const pipeUse = {};
    const results = [];
    for (const circuit of circuits || []) {
      const from = circuit.boardNode;
      const targets = circuit.targets || [];
      const circuitResult = { id: circuit.id, routes: [], unreachable: [] };
      for (const target of targets) {
        const path = route(from, target.node);
        if (path === null) {
          circuitResult.unreachable.push(target.id || target.node);
          continue;
        }
        circuitResult.routes.push({ target: target.id || target.node, pipes: path });
        for (const pipeId of path) {
          if (!pipeUse[pipeId]) pipeUse[pipeId] = {};
          pipeUse[pipeId][circuit.id] = (pipeUse[pipeId][circuit.id] || 0) + (circuit.wireCount || 1);
        }
      }
      results.push(circuitResult);
    }
    return { circuits: results, pipeUse };
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { traceWirePaths };
  root.traceWirePathsExperiment = traceWirePaths;
})(typeof globalThis !== "undefined" ? globalThis : this);
