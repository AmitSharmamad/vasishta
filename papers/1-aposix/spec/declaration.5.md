```
DECLARATION(5)                    Agent Standards                    DECLARATION(5)

NAME
    declaration — what a noun declares in order to conform

SYNOPSIS
    declaration := config  pieces  auth

FIELDS
    config
        tool            the protocol that reaches it (protocol(7))
        url | dsn       where it is
        timeouts        connect, read, total
        version

    pieces              every piece, piece(5); nothing undeclared executes

    auth
        type            key | oauth | none
        place, name     where the credential goes — put there by the runtime,
                        never seen by the model
        prefix
        allowed_hosts   the only hosts a call may reach
        allowed_headers the only headers a call may set

SEMANTICS
    The declaration is the complete statement of what an agent can ever do to
    the noun.  The runtime reads it at install and on every call.  It never
    names a model, an agent, or a framework.

    Two nouns reached by the same protocol differ only in their declarations.
    A new flavour of the same kind of thing is a new declaration, not new
    code.

ERRORS
    ENOENT    the noun is not installed
    EACCES    no credential, or expired, or rejected
    EPIPE     a call outside allowed_hosts or allowed_headers; never executed

SEE ALSO
    piece(5), protocol(7), aposix(7)
```
