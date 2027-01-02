# Engineering Lab instructions
Work only on the isolated lab branch. Do not deploy or merge main.
Preserve existing application behavior and manually locked routes.
Model rooms, terminals, circuits, candidate edges and physical conduits separately.
Use hard constraints for electrical separation, conductor capacity, derating, allowed geometry and connectivity. Missing safety data must be reported, not assumed valid.
Optimize unique chase length, junction boxes, connections, shared conduits, conduit length and conductor length. Report raw metrics, not invented savings.
Use room-level lighting and socket circuits and dedicated large loads. Ceiling band default 40–60 cm, configurable.
Run python -m unittest discover -s engineering-lab before proposing changes.
Compare identical fixtures against baseline. Do not claim compliance or global optimality from heuristic results.
No external dependencies until license, provenance and security review. No customer data sent to external services.
