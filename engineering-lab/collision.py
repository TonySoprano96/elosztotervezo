"""Conservative axis-aligned obstacle filtering; not structural approval."""
from dataclasses import dataclass
from math import isfinite
from model import plan

@dataclass(frozen=True)
class Obstacle:
    lower: tuple
    upper: tuple

def validate_point(p):
    if len(p)!=3 or not all(isfinite(x) for x in p):
        raise ValueError("Invalid point")

def intersects(a,b,obstacle,clearance=0.0):
    for p in (a,b,obstacle.lower,obstacle.upper):
        validate_point(p)
    if not isfinite(clearance) or clearance<0:
        raise ValueError("Invalid clearance")
    if any(lo>hi for lo,hi in zip(obstacle.lower,obstacle.upper)):
        raise ValueError("Invalid obstacle")
    if sum(x!=y for x,y in zip(a,b))!=1:
        raise ValueError("Expected axis-aligned nonzero segment")
    return all(max(x,y)>=lo-clearance and min(x,y)<=hi+clearance
               for x,y,lo,hi in zip(a,b,obstacle.lower,obstacle.upper))

def plan_clear(nodes,segments,source,targets,obstacles,clearance=0.0):
    nodes=list(nodes)
    obstacles=list(obstacles)
    index={n.id:n.xyz for n in nodes}
    if not isfinite(clearance) or clearance<0:
        raise ValueError("Invalid clearance")
    allowed=[]
    blocked=[]
    for s in segments:
        if s.a not in index or s.b not in index:
            raise ValueError("Unknown endpoint")
        if not s.approved:
            continue
        if any(intersects(index[s.a],index[s.b],o,clearance) for o in obstacles):
            blocked.append((s.a,s.b))
        else:
            allowed.append(s)
    result=plan(nodes,allowed,source,list(targets))
    result["blocked_segments"]=blocked
    return result
