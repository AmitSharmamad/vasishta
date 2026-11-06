```
SPEC(7)                           Agent Standards                           SPEC(7)

NAME
    spec — the whole standard as one grammar; the pages refine it, never
    add to it

METHOD
    Each line below introduces its terms over the terms above it.  A
    production uses only terms already defined.  A description may point
    forward by page, never by a new term.  A term's first appearance is
    its definition.  Every list is closed; "etc." does not occur.

GRAMMAR
    actor      := agent | user | world                              actor(7)
    world      := noun | surface                                    actor(7)
    edge       := agent→world | world→agent | agent→user | user→agent
                                                                    actor(7)
    say        := the agent's words to the user       agent→user   actor(7)

    thing      := piece | control                                   atty(7)
    frame      := text values controls                              atty(7)
    action     := out(thing, input) → result          agent→world  atty(7)
    executor   := protocol | client                   beneath an action
                                                                    atty(7)
    push       := in(): a stream of frames            world→agent  atty(7)

    interrupt  := user:  message | resolve | install | uninstall
                | world: webhook | timer | advanced   →agent       interrupt(7)

    verdict    := allow | wait | deny                 on an action verdict(7)
    hold       := an action with verdict wait, stopped before it runs
                                                      agent→user   hold(7)
    resolution := continue | refuse | perform         ends a hold  hold(7)
    errno      := ENOENT | EINVAL | EACCES | EFAULT | EINTR | EAGAIN
                | EPIPE | ETIMEDOUT                                errno(3)

    piece      := name shape verdict                                piece(5)
    control    := id role kind verdict                              control(5)
    noun       := config pieces auth                                declaration(5)
    protocol   := an executor that carries an action to a noun     protocol(7)

    aposix     := a noun, declared, carried by a protocol:
                  atty without in()                                aposix(7)
    runtime    := the boundary between the actors; not an actor    runtime(7)

NAMES
    atty       the two edges between agent and world: out() and in()
    aposix     atty without in(): what a noun conforms to

COUNTS
    3 actors · 4 edges · 2 kinds of thing · 7 interrupts · 3 verdicts ·
    3 resolutions · 8 errno · 1 handshake

SEE ALSO
    actor(7), atty(7), interrupt(7), verdict(7), hold(7), errno(3),
    piece(5), control(5), declaration(5), protocol(7), aposix(7),
    runtime(7)
```
