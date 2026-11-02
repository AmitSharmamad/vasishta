```
APOSIX(7)                         Agent Standards                         APOSIX(7)

NAME
    aposix — the standard a thing in the world conforms to so that an agent
    can be onboarded to it

SYNOPSIS
    noun      := a service or an app, with its declaration
    verb      := a piece — one thing that may be done to a noun — with its hitl
    protocol  := the one way an agent reaches a noun; executes dumbly, secures in code
    gate      := on every call: run | refuse(errno) | hold
    runtime   := what enforces all of the above

DESCRIPTION
    The agent is the portable program; the world conforms.  A thing in the
    world conforms by declaring how it is reached, every piece that may be
    done to it, and its security (declaration(5)).  The agent reaches it only
    through a protocol (protocol(7)), whose code carries the security.  Every
    call passes the gate (gate(7)).  Nothing the agent can do exists outside
    a declaration.

    The action space is finite: it is the pieces of the installed nouns, and
    a new noun, flavour or protocol adds pieces, never a new kind of act.

    It is secure by construction: the boundary is a property of the
    declarations and the protocol code, readable before the agent runs, and
    independent of the model behind the agent.

THE AGENT ON BOTH ENDS
    install   a declaration enters the world as a package, or is produced
              from the thing's own documentation; the agent may do this
              itself, under the gate
    use       from then on the agent calls pieces through protocols

CONFORMING TO
    A thing conforms if it executes nothing undeclared and declares hitl on
    every piece.

    A protocol conforms if its code reaches only declared hosts, attaches the
    credential itself, taints what it brings in, and declares its traits.

    A runtime conforms if it
        holds every hitl piece, uncatchably, until a human decides;
        refuses every undeclared call;
        never gives the model a credential;
        taints untrusted results as data, never instructions;
        requires every call's authority to chain to the user;
        bounds egress to declared hosts;
        logs every call with its citation.

    A declaration without a conformant runtime is a hint, not a boundary.

NON-CLAIMS
    The boundary bounds the kind of act, not its correctness: inside a
    declared piece without hitl, a wrong call is still a call.

    Taint stops injected content from authorising an act; it does not stop
    it from misleading.

    A careless declaration is a visible hole, not an impossible one; hence
    hitl is true unless declared false, and a runtime may raise it, never
    lower it.

    A protocol with an unbounded argument space (a shell) is finite only
    under hitl, or a sandbox beneath it.

    Availability, cost, and the truth of answers are not this standard's.

SEE ALSO
    declaration(5), piece(5), protocol(7), gate(7), errno(3)
```
