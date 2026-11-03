```
DECLARATION(5)                    Agent Standards                    DECLARATION(5)

NAME
    declaration — what a noun states in order to conform

SYNOPSIS
    noun := config pieces auth

FIELDS
    config
        tool            the protocol that reaches it (protocol(7))
        url | dsn       where it is
        timeouts        connect, read, total
        version

    pieces              every piece (piece(5)); nothing undeclared runs

    auth
        type            key | oauth | none
        place, name     where the credential goes: put there by the
                        runtime, never seen by the model
        prefix
        allowed_hosts   the only hosts an action may reach
        allowed_headers the only headers an action may set

SEMANTICS
    The declaration is the complete statement of what an agent can ever
    do to the noun.  It is the one frame a noun has: pulled at install,
    read by search, never repainted.  A new version is a new declaration.

    It never names a model, an agent or a framework.  Two nouns reached
    by the same protocol differ only in their declarations.

ERRORS
    ENOENT    the noun is not installed
    EACCES    no credential, or expired, or rejected
    EPIPE     outside allowed_hosts or allowed_headers; never executed

SEE ALSO
    piece(5), protocol(7), aposix(7)
```
