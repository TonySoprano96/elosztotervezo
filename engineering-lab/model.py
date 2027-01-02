"""Experimental spatial graph adapter. No electrical compliance certification."""
from dataclasses import dataclass
from math import dist, isfinite
from routing import route

@dataclass(frozen=True)
class Node:
    id: str
    xyz: tuple
    room: str = ""

@dataclass(frozen=True)
class Segment:
    a: str
    b: str
    approved: bool = False
    cost_per_m: float = 1.0

def plan(nodes, segments, source, targets, reuse_factor=0.25):
    index = {n.id:n for n in nodes}
    if len(index)!=len(nodes):
        raise ValueError("Duplicate node")
    for n in nodes:
        if len(n.xyz)!=3 or not all(isfinite(x) for x in n.xyz):
            raise ValueError("Invalid coordinates")
    if source not in index or any(t not in index for t in targets):
        raise ValueError("Unknown terminal")
    edges=[]
    for s in segments:
        if s.a not in index or s.b not in index:
            raise ValueError("Unknown segment endpoint")
        if not s.approved:
            continue
        a,b=index[s.a].xyz,index[s.b].xyz
        if sum(x!=y for x,y in zip(a,b))!=1:
            raise ValueError("Segment must be axis aligned")
        length=dist(a,b)
        edges.append((s.a,s.b,length,length*s.cost_per_m))
    result=route(edges,source,targets,reuse_factor)
    result["geometry"]={t:[index[n].xyz for n in path] for t,path in result["paths"].items()}
    result["electrical_validation"]="NOT_PERFORMED"
    return result
