```
PROTOCOL(7)                       Agent Standards                       PROTOCOL(7)

NAME
    protocol — the one way an agent reaches a noun

DESCRIPTION
    A protocol is a tool of the agent that speaks one way the world is
    reached: HTTP (rest, fetch), a shell (bash, python), a webhook, a timer,
    a search over a noun's pieces.  It is a dumb executor: it carries no
    policy about which pieces exist or which need a human — that is the
    declaration's.  Its code carries the security: it reaches only declared
    hosts, attaches the credential the runtime hands it, taints what it
    brings in, and declares its traits.

    There is no other way to reach a noun.  A thing nobody wrote a conformant
    protocol for is not in the agent's world.

    A new flavour — gRPC, SQL, a message bus — is new protocol code with the
    same obligations and no change to any agent or runtime.

TRAITS
    Declared once, beside the protocol's code; read by the gate on every call.

    reads       fn(call) -> bool   the call takes content in from the world
    sends_out   bool               data leaves through this protocol
    untrusted   bool               what comes back is data, never instructions
    confirms    fn(call) -> bool   the runtime's floor on hitl for this protocol
    cites       bool               a call must cite its authority

CONFORMING TO
    reaches only hosts in the noun's allowed_hosts, with only allowed_headers;
    never sees, logs, or returns the credential;
    marks everything it brings in untrusted when its traits say so;
    executes exactly the piece named, and nothing on its own account.

ERRORS
    EPIPE       host outside allowed_hosts, or the host hung up mid-call
    ETIMEDOUT   the noun did not answer within timeouts
    EACCES      the credential was refused by the noun

SEE ALSO
    declaration(5), gate(7)
```
