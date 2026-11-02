```
ERRNO(3)                          Agent Standards                          ERRNO(3)

NAME
    errno — the ways the boundary says no

LIST
    ENOENT      no such noun, or no such piece
    EINVAL      the call does not fit the piece's shape
    EACCES      no authority: no credential, expired, rejected, or not the
                presenter's to use
    EFAULT      the call cites nothing where the gate requires authority
    EINTR       held, then refused by the human
    EPIPE       outside allowed_hosts or allowed_headers; or the host hung up
    ETIMEDOUT   the noun did not answer in time

SEMANTICS
    Every errno is returned to the agent as the call's result, as data.  A
    refusal is never silent and never executed in part.  The list is closed:
    a conformant runtime returns no other.

SEE ALSO
    gate(7)
```
