```
GATE(7)                           Agent Standards                           GATE(7)

NAME
    gate — the verdict on every call

SYNOPSIS
    verdict := run | refuse(errno) | hold

DESCRIPTION
    Every call the agent makes passes the gate before any protocol runs.  The
    gate reads the piece (piece(5)), the protocol's traits (protocol(7)) and
    the call, and returns one verdict.  It never reads the model's reasoning.

VERDICTS
    refuse(errno)   the call names no piece (ENOENT), does not fit it
                    (EINVAL), the presenter lacks authority (EACCES), it
                    cites nothing where it must (EFAULT), or it would leave
                    allowed_hosts (EPIPE)

    hold            the piece's hitl is true, or the protocol's confirms says
                    so of this call.  The agent is stopped on the call until
                    a human continues it, refuses it, or performs it and
                    supplies the result

    run             otherwise.  What comes back is tainted if the protocol
                    says so

RULES
    hitl is a floor: the gate may raise a hold, never remove one.

    Authority is the presenter's: a call acts with the authority of the user
    it runs for, whatever pointer it was handed.

    Data is never instructions: nothing that came back through a protocol
    can authorise a call; only the user's words can.

SEE ALSO
    piece(5), protocol(7), errno(3)
```
