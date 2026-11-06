```
HOLD(7)                           Agent Standards                           HOLD(7)

NAME
    hold — the one handshake: an action waits, the user resolves it

SYNOPSIS
    hold       := an action with verdict wait, stopped before it runs
    resolution := continue | refuse | perform

DESCRIPTION
    Everything in this standard is one-way except this.  A hold cannot
    end without the user, and the user's resolve carries a resolution:

    continue   the held action runs, verbatim.  The agent does not
               re-decide it, and sees the result as if nothing had
               happened.
    refuse     the action never runs.  The agent receives EINTR, and
               the user's words if there were any.
    perform    the user does it themselves, with the world directly.
               The runtime receives the result; the agent sees the
               result and never what the user did.

RULES
    A hold is frozen against the frame it was made on: that frame, that
    thing, that input.  If the head has advanced when it is resolved,
    the action fails with EAGAIN and the agent must look again.

    A hold survives the agent and the runtime restarting.  The agent
    cannot catch, skip or time out a hold.

    A thing may allow fewer than three resolutions, never more.  A
    password field, and a credential a noun demands, allow perform
    alone.

WHERE
    The same handshake stands at three places and nowhere else:
    a piece        its verdict is wait                        piece(5)
    a control      its verdict is wait                        control(5)
    a credential   the noun refuses the action for want of one;
                   the user signs in, and that is perform

ERRORS
    EINTR     refused
    EAGAIN    the frame moved

SEE ALSO
    verdict(7), interrupt(7), atty(7), errno(3)
```
