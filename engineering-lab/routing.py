"""Experimental graph routing; not an electrical safety validator."""
from heapq import heappush, heappop
from math import isfinite

def route(edges, source, targets, reuse_factor=0.25):
    """Edges: (node_a, node_b, positive_length, positive_cost).
    Nodes are strings. Only prevalidated edges may be supplied.
    Greedy shared-path heuristic; not a globally optimal Steiner solver.
    """
    if not 0 < reuse_factor <= 1:
        raise ValueError("Invalid reuse factor")
    graph = {}
    for a,b,length,cost in edges:
        if a == b or not all(isfinite(v) and v > 0 for v in (length,cost)):
            raise ValueError("Invalid edge")
        key = tuple(sorted((a,b)))
        if any(n == b for n, *_ in graph.get(a, [])):
            raise ValueError("Duplicate edge")
        graph.setdefault(a, []).append((b,length,cost,key))
        graph.setdefault(b, []).append((a,length,cost,key))
    used = {}
    paths = {}
    for target in sorted(set(targets)):
        heap = [(0.0, source, ())]
        best = {}
        while heap:
            cost,node,path = heappop(heap)
            if node in best:
                continue
            best[node] = cost
            if node == target:
                paths[target] = [source] + [step[0] for step in path]
                for _,key,length in path:
                    used[key] = length
                break
            for nxt,length,weight,key in graph.get(node, []):
                if nxt not in best:
                    heappush(heap,(cost+weight*(reuse_factor if key in used else 1),nxt,path+((nxt,key,length),)))
        else:
            raise ValueError("Unreachable target: "+target)
    return {"paths": paths, "unique_length": sum(used.values()), "segments": sorted(used)}

if __name__ == "__main__":
    edges = [("D","J",4,4),("J","A",2,2),("J","B",2,2),("D","B",5,5)]
    assert route(edges,"D",["A","B"])["unique_length"] == 8
    print("Smoke test passed")
