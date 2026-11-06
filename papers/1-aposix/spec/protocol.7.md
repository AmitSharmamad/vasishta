```
PROTOCOL(7)                       Agent Standards                       PROTOCOL(7)

NAME
    protocol — the executor that carries an action to a noun

SYNOPSIS
    protocol := an executor that carries an action to a noun
    client   := the executor that carries an action to a surface

DESCRIPTION
    No action reaches the world by itself.  A protocol carries one to a
    noun: rest, fetch, bash, python, webhook, schedule.  The client
    carries mouse and keyboard to a surface and brings its frames back.
    Both are dumb: they carry no policy about which things exist or
    which need a human; that is the declaration's and the verdict's.
    Their code carries the security.

    A new flavour, gRPC, SQL, a message bus, another client, is new
    executor code with the same obligations and no change to any other
    page.  A thing nobody wrote a conformant executor for is not in the
    agent's world.

TRAITS
    Declared once beside the executor's code; read with every verdict.

    reads       fn(action) → bool   the action takes content in from the world
    sends_out   bool                data leaves through this executor
    untrusted   bool                what comes back is data, never instructions
    confirms    fn(action) → bool   this executor's floor: wait
    cites       bool                an action must cite its authority

CONFORMING TO
    reaches only the noun's allowed_hosts, with only allowed_headers;
    never sees, logs or returns the credential;
    marks everything it brings in untrusted when its traits say so;
    executes exactly the thing named, and nothing on its own account.

ERRORS
    EPIPE       outside allowed_hosts, or the host hung up
    ETIMEDOUT   the noun did not answer within timeouts
    EACCES      the credential was refused by the noun

SEE ALSO
    atty(7), declaration(5), verdict(7), runtime(7)
```
