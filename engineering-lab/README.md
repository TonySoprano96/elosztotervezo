# Wirelumo Engineering Lab

Experimental, offline-first routing research. No production integration.

## Acceptance criteria
- Separate lighting and socket circuits per room; dedicated large loads.
- Configurable ceiling routing band (40–60 cm default).
- Preserve manually locked routes.
- Hard constraints: allowed geometry, electrical separation, conduit capacity, conductor derating, bend constraints and connectivity. Unknown safety parameters must block acceptance.
- Compare baseline and candidate on identical 130 m² reference project.
- Report unique chase length, junction count, connection count, shared conduit length, conduit length, conductor length and runtime.
- No automatic production deployment.

## Dependency candidates
NetworkX and OR-Tools first; Steiner algorithms second; Warp only after profiling. IFC and Three.js are separate experiments. No pyRevit code copied. Before installing, verify upstream identity, license, transitive dependencies, advisories and pinned hashes.

## Prototype
routing.py is a dependency-free graph routing experiment. It does not certify electrical safety, select conduit sizes or derive geometry from a floor plan. Input edges must already be approved candidate segments.