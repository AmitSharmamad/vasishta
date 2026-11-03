```
ATTY(7)                           Agent Standards                           ATTY(7)

NAME
    atty — the agent's terminal: the two edges between agent and world

SYNOPSIS
    thing    := piece | control              what an action lands on
    frame    := text values controls         the whole surface, once
    action   := out(thing, input) → result   agent→world
    executor := protocol | client            what carries an action
    push     := in(): a stream of frames     world→agent

DESCRIPTION
    out() is the only way the agent acts on the world.  An action lands
    on exactly one thing, a piece of a noun or a control of a surface,
    with an input that fits it, and returns a result.  Every action is
    judged before its executor runs (verdict(7)).  A protocol carries an
    action to a noun; the client carries one to a surface (protocol(7)).

    in() is the only way the world shows the agent anything unasked.  A
    surface appends a frame on every change.  A frame is the whole
    surface, never a delta.  The agent reads the head of the stream, the
    latest frame and nothing older, with look.  The head advancing is an
    interrupt (interrupt(7)); the agent never blocks on it.

    A noun has no in().  It never paints: a read of it is an action whose
    executor says reads (aposix(7)).

    The agent's tools are look, mouse and keyboard.  They are not atty:
    look reads in(); mouse and keyboard are actions on controls.

INVARIANTS
    Nothing shown bypasses in().  Nothing accepted bypasses out().
    A surface cannot tell a human from an agent.
    out() on a surface returns nothing; the consequence is painted.
    out() on a noun returns the result; nothing is ever repainted.

NOT ATTY
    Instances, windows, opening and closing a surface.
    Delivery of "the head advanced": the runtime's.
    Whether an action that leaves the surface may: control(5), runtime(7).
    The human present at the same surface: later.

ERRORS
    ENOENT    no such thing in the head frame or in the declaration
    EINVAL    the input does not fit the thing
    EAGAIN    the head advanced while the action was held; look again

SEE ALSO
    spec(7), actor(7), piece(5), control(5), verdict(7), interrupt(7),
    protocol(7), aposix(7)
```
