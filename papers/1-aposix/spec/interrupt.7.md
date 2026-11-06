```
INTERRUPT(7)                      Agent Standards                      INTERRUPT(7)

NAME
    interrupt — what reaches the agent unasked, by actor

SYNOPSIS
    interrupt := user:  message | resolve | install | uninstall
               | world: webhook | timer | advanced

DESCRIPTION
    An interrupt is inbound only.  The agent raises none, and none is a
    tool: the agent can receive one, never call one.

    user
        message     words; starts a turn
        resolve     ends a hold with a resolution (hold(7))
        install     a noun or a surface enters the world
        uninstall   it leaves, with everything that hangs off it

    world
        webhook     a noun called in
        timer       a moment the agent scheduled arrived
        advanced    a surface's head advanced

    A hold is not an interrupt.  It is the runtime stopping the agent on
    the agent's own action; the resolve that ends it is the interrupt,
    and the only interrupt that answers something the agent did.

    When the agent sees an interrupt, in what order, and what survives a
    restart is delivery: the runtime's, and not specified here.

CLOSED
    Seven kinds, two actors.  A conformant runtime delivers no other.

SEE ALSO
    actor(7), hold(7), atty(7), runtime(7)
```
