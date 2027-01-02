"""Synthetic graph benchmark; not a validated building design."""
import json
from time import perf_counter
from routing import route

def benchmark():
    edges=[("D","J",4,4),("J","A",2,2),("J","B",2,2),("D","B",5,5)]
    results={}
    for name,factor in [("baseline",1),("shared",0.25)]:
        start=perf_counter()
        result=route(edges,"D",["A","B"],factor)
        lengths={tuple(sorted((a,b))):l for a,b,l,c in edges}
        traversals=sum(sum(lengths[tuple(sorted((a,b)))] for a,b in zip(p,p[1:])) for p in result["paths"].values())
        results[name]={"unique_route_m":result["unique_length"],"total_path_m":traversals,"shared_path_overlap_m":traversals-result["unique_length"],"runtime_ms":(perf_counter()-start)*1000,"paths":result["paths"]}
    results["unique_route_reduction_percent"]=100*(1-results["shared"]["unique_route_m"]/results["baseline"]["unique_route_m"])
    return results

if __name__=="__main__":
    print(json.dumps(benchmark(),indent=2))
