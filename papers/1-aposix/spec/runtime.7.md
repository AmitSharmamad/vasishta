```
RUNTIME(7)                        Agent Standards                        RUNTIME(7)

NAME
    runtime — the boundary between the actors; not an actor

CONFORMING TO
    A runtime conforms if it
        judges every action with exactly one verdict before its
            executor runs;
        holds every wait uncatchably, across restarts, until the user
            resolves it, and runs a continued action frozen;
        refuses every action on an undeclared thing, never executed in
            part;
        never gives the model a credential: it attaches one to the
            executor itself;
        taints what an untrusted executor brings in, and lets nothing
            tainted authorise an action;
        chains every action's authority to the user;
        bounds egress to what is declared: allowed_hosts, kind leaves;
        keeps the head of every stream, and interrupts the agent when
            it advances;
        delivers every interrupt at the agent's next boundary;
        returns every refusal as an errno from the closed list, as data;
        logs every action with its verdict and its authority.

    A declaration without a conformant runtime is a hint, not a boundary.

SEE ALSO
    actor(7), atty(7), verdict(7), hold(7), interrupt(7), errno(3)
```
