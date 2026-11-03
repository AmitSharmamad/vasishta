```
APOSIX(7)                         Agent Standards                         APOSIX(7)

NAME
    aposix — what a noun conforms to: atty without in()

SYNOPSIS
    aposix := a noun, declared (declaration(5)), carried by a protocol
              (protocol(7)), judged like everything else (verdict(7))

DESCRIPTION
    A noun never paints.  Everything the agent knows of it was pulled:
    the declaration at install, the pieces by search, the state by
    actions whose executor says reads.  What a noun sends unasked
    arrives as interrupts, webhook and timer, never as frames.

    So aposix is atty with the push removed and nothing else changed:
    the same actions, the same verdict, the same hold, the same errno.
    The result comes back from out() itself, because nothing will be
    repainted.

    The agent is on both ends.  At the user's word it installs a noun,
    reading its declaration; from then on it uses the noun through
    actions on its pieces.

    The action space is finite: the pieces of the installed nouns.  A
    new noun, flavour or protocol adds pieces, never a new kind of act.
    The boundary is a property of the declarations and the executor
    code, readable before any model runs and independent of the model
    behind the agent.  That is what secure by construction means here.

NON-CLAIMS
    The boundary bounds the kind of act, not its correctness: inside a
    piece with verdict allow, a wrong action is still an action.

    Taint stops injected content from authorising an action; it does
    not stop it from misleading.

    A careless declaration is a visible hole, not an impossible one;
    hence absent means wait, and a runtime may raise a verdict, never
    lower it.

    An executor with an unbounded input space (a shell) is finite only
    under wait, or a sandbox beneath it.

    Availability, cost, and the truth of answers are not this standard's.

SEE ALSO
    spec(7), atty(7), declaration(5), piece(5), protocol(7), verdict(7),
    hold(7), errno(3), runtime(7)
```
