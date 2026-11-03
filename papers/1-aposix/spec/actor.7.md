```
ACTOR(7)                          Agent Standards                          ACTOR(7)

NAME
    actor — the three parties; everything else is an edge between two

SYNOPSIS
    actor := agent | user | world
    world := noun | surface
    edge  := agent→world | world→agent | agent→user | user→agent

DESCRIPTION
    agent    acts, and is the one interrupted.  Its authority is never
             its own: whatever it does, it does for the user.  It raises
             no interrupt.

    user     the authority.  Only the user's words can authorise
             anything.  The user reaches the agent only as interrupts.

    world    everything the agent reaches.  A noun is declared and never
             paints (declaration(5)); a surface paints, and declares
             nothing but its controls (atty(7)).  The world reaches the
             agent only as push and as interrupts.

    The runtime is not an actor.  It is the boundary between the three,
    where the verdict, the hold and delivery live (runtime(7)).

EDGES
    agent→world    action                        atty(7)
    world→agent    push; interrupt               atty(7), interrupt(7)
    agent→user     say; hold                     hold(7)
    user→agent     interrupt                     interrupt(7)

    user↔world     outside this standard: the user at the world's own
                   surface.  It enters only as the resolution perform.

    say is the agent's words to the user.  It ends a turn.  It is not
    an action: no verdict, no hold, no executor.

CLOSED
    There is no fourth actor.  Whatever is none of these is in the world.

SEE ALSO
    spec(7), atty(7), interrupt(7), hold(7), runtime(7)
```
