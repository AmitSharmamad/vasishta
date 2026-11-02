```
CONTROL(5)                        Agent Standards                        CONTROL(5)

NAME
    control — one thing on a frame that acts or takes input

SYNOPSIS
    control := id  role  kind  verdict

FIELDS
    id        stable across frames while the control exists
    role      button | field | link | menu | choice | drop
    kind      within   the action stays in the app
              leaves   the action opens something outside it — a URL, another
                       app — and is judged by the gate's egress rule first
    verdict   allow | wait(continue, refuse, perform) | deny.  Absent means wait.

SEMANTICS
    An action names exactly one control by id, with a value where the role
    takes one: text for a field, a choice, a pointer for a drop.

    A control that only takes input is governed by its verdict on each
    keystroke; a control that acts, on the action.

    A control absent from the current frame does not exist.

ERRORS
    ENOENT    not in this frame
    EINVAL    the value does not fit the role
    EACCES    denied

SEE ALSO
    atty(7), piece(5)
```
