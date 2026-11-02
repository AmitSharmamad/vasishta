```
PIECE(5)                          Agent Standards                          PIECE(5)

NAME
    piece — one thing that may be done to a noun; the verbs

SYNOPSIS
    piece := name  shape  hitl

FIELDS
    name    unique within the noun
    shape   the call's and the result's shape: an endpoint and its
            parameters, a command and its arguments
    hitl    true | false.  Absent means true.

SEMANTICS
    A call names exactly one piece and fits its shape.

    A piece with hitl true is held before execution: the runtime stops the
    agent on the call and asks a human, who continues it, refuses it, or
    performs it themselves and supplies the result.  On continue the held
    call runs verbatim; the agent does not re-decide it.  The hold survives
    the agent and the runtime restarting.

    hitl is the only source of a hold.  No hold is derived from a piece's
    method, its name, or what it seems to do.  Nothing the agent does can
    lower a piece's hitl; a runtime may raise it.

    The pieces of the installed nouns are the agent's whole action space.

ERRORS
    ENOENT    no such piece
    EINVAL    the call does not fit the shape
    EACCES    the presenter has no authority over the piece or its arguments
    EINTR     held, then refused
    EFAULT    the call cites no authority where the gate requires one

SEE ALSO
    declaration(5), gate(7)
```
