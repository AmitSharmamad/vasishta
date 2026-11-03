```
CONTROL(5)                        Agent Standards                        CONTROL(5)

NAME
    control — a thing of a surface

SYNOPSIS
    control := id role kind verdict

FIELDS
    id        stable across frames while the control exists
    role      button | field | link | menu | choice | drop
    kind      within   the action stays in the surface
              leaves   the action opens something outside it, a URL or
                       another surface; the runtime judges it as egress
                       first (runtime(7))
    verdict   allow | wait | deny.  Absent means wait.

SEMANTICS
    A mouse or keyboard action names exactly one control of the head
    frame, with an input where the role takes one: text for a field, a
    choice, a pointer for a drop.

    A control that only takes input is judged on each keystroke; a
    control that acts, on the action.

    A control absent from the head frame does not exist.

    A control's verdict is the only source of a hold on it.  None is
    derived from its label, its role, or what it seems to do.

ERRORS
    ENOENT    not in the head frame
    EINVAL    the input does not fit the role
    EACCES    denied
    EINTR     held, then refused
    EAGAIN    held, and the frame moved

SEE ALSO
    atty(7), verdict(7), hold(7), runtime(7)
```
