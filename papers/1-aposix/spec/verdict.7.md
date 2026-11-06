```
VERDICT(7)                        Agent Standards                        VERDICT(7)

NAME
    verdict — the one judgement on every action

SYNOPSIS
    verdict := allow | wait | deny

DESCRIPTION
    Every action is judged before its executor runs, and the judgement
    is one of three.  It is read off the thing's declaration and the
    executor's traits; never off the model's reasoning, the action's
    name, or what the action seems to do.

    allow   the action runs, now, verbatim.
    wait    the action is held: the agent is stopped on it until the
            user resolves it (hold(7)).
    deny    the action never runs; the agent receives an errno as the
            result (errno(3)).

    Absent means wait.

    A verdict is static: declared once with the thing, the same for
    every agent and every model.  A runtime may raise one, allow to
    wait, wait to deny; never lower one.  Nothing the agent does changes
    a verdict.

CLOSED
    There is no fourth verdict, and no verdict carries a condition.

SEE ALSO
    hold(7), errno(3), piece(5), control(5), protocol(7)
```
