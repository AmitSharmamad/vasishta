```
PIECE(5)                          Agent Standards                          PIECE(5)

NAME
    piece — a thing of a noun; the verbs

SYNOPSIS
    piece := name shape verdict

FIELDS
    name      unique within the noun
    shape     the input's and the result's shape: an endpoint and its
              parameters, a command and its arguments
    verdict   allow | wait | deny.  Absent means wait.
              hitl true | false is its two-valued spelling: wait | allow.

SEMANTICS
    An action names exactly one piece, and its input fits the shape.

    A piece's verdict is the only source of a hold on it.  None is
    derived from its method, its name, or what it seems to do.

    The pieces of the installed nouns are the agent's whole action space
    on nouns.

ERRORS
    ENOENT    no such piece
    EINVAL    the input does not fit the shape
    EACCES    denied, or no authority over the piece or its input
    EINTR     held, then refused
    EFAULT    no authority cited where one is required

SEE ALSO
    declaration(5), verdict(7), hold(7), atty(7)
```
