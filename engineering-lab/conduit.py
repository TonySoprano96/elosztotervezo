"""Geometric screening only. No regulatory defaults or installation approval.

Use size_plan(plan_clear(...), runs, catalog, limit_pct, ...).
runs[target] = Run(circuit_id, conduit_group, {physical_wire_id: OD_mm}).
Repeat IDs only for the same physical wire on a shared feeder.
Different groups occupy separate pipes, even along the same chase.
catalog maps product IDs to verified clear inside diameters in mm.
limit_pct must come from project data applicable to the entire group.
locks maps (sorted endpoint A, endpoint B, group) to a fixed product ID.
See test_conduit.py for a runnable fixture using synthetic dimensions.
"""
from dataclasses import dataclass
from fractions import Fraction
from math import isfinite


@dataclass(frozen=True)
class Run:
    circuit: str
    group: str
    wires: dict


def _id(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Missing identifier")
    return value


def _number(value):
    if type(value) not in (int, float) or not isfinite(value) or value <= 0:
        raise ValueError("Positive finite measurement required")
    return Fraction(str(value))


def _screen(wires, catalog, limit, locked):
    # Circular sections: 100 * sum(OD²) / ID². Compare before rounding.
    diameters = sorted(wires.values(), reverse=True)
    occupied = sum(d*d for d in diameters)
    minimum = sum(diameters[:2])  # necessary, not sufficient for packing
    for product, bore in catalog:
        if locked is not None and locked != product:
            continue
        fill = 100 * occupied / (bore*bore)
        if bore >= minimum and fill <= limit:
            return dict(status="GEOMETRIC_CANDIDATE", product=product,
                        inside_mm=float(bore), fill_pct=float(fill))
    return dict(status="LOCK_CONFLICT" if locked else "NO_FIT",
                product=None, inside_mm=None, fill_pct=None)


def size_plan(plan, runs, catalog, limit_pct, *, locks=None,
              sharing_allowed=None, derating_checked=None):
    """Return preliminary candidates. Invalid or incomplete dimensions raise
    ValueError. A blocker always prevents acceptance. Never modifies the plan.
    """
    limit = _number(limit_pct)
    if limit > 100 or not isinstance(catalog, dict) or not catalog:
        raise ValueError("Invalid limit or missing catalog")
    products = sorted(((_id(k), _number(v)) for k, v in catalog.items()),
                      key=lambda item: (item[1], item[0]))
    paths = plan.get("paths")
    if not paths or not isinstance(runs, dict) or runs.keys() != paths.keys():
        raise ValueError("Supply wire data for every routed terminal")
    locks = {} if locks is None else locks
    if not isinstance(locks, dict):
        raise ValueError("Invalid locks")
    pipes, identities = {}, {}
    sources = set()
    for target, path in paths.items():
        run = runs[target]
        if not isinstance(run, Run) or not isinstance(run.wires, dict) or not run.wires:
            raise ValueError("Missing physical wires")
        circuit, group = _id(run.circuit), _id(run.group)
        nodes = [_id(node) for node in path]
        if len(nodes) < 2 or nodes[-1] != target or len(set(nodes)) != len(nodes):
            raise ValueError("Invalid terminal path")
        sources.add(nodes[0])
        wires = {_id(k): _number(v) for k, v in run.wires.items()}
        for wire, diameter in wires.items():
            identity = (circuit, group, diameter)
            if identities.setdefault(wire, identity) != identity:
                raise ValueError("Conflicting physical wire data")
        for a, b in zip(nodes, nodes[1:]):
            key = (*sorted((a, b)), group)
            pipes.setdefault(key, {}).update(wires)
    if len(sources) != 1 or {k[:2] for k in pipes} != {
            tuple(sorted(edge)) for edge in plan["segments"]}:
        raise ValueError("Path and segment mismatch")
    if locks.keys() - pipes.keys() or any(_id(p) not in catalog for p in locks.values()):
        raise ValueError("Unknown locked pipe or product")
    rows = []
    for key, wires in sorted(pipes.items()):
        circuits = sorted({identities[w][0] for w in wires})
        locked = locks.get(key)
        result = _screen(wires, products, limit, locked)
        blockers = []
        if result["product"] is None:
            blockers.append(result["status"])
        if derating_checked is not True:
            blockers.append("DERATING_UNVERIFIED")
        if len(circuits) > 1 and sharing_allowed is not True:
            blockers.append("SHARING_UNVERIFIED")
            result.update(product=None, inside_mm=None, fill_pct=None,
                          status="SHARING_BLOCKED")
        rows.append(dict(segment=key[:2], group=key[2], circuits=circuits,
                         wire_count=len(wires), locked=locked, blockers=blockers,
                         **result))
    return dict(pipes=rows, limit_pct=float(limit), electrical_validation="NOT_PERFORMED",
                approved=False)
