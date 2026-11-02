```
ATTY(7)                           Agent Standards                           ATTY(7)

NAME
    atty — the agent's terminal: what an app is built on so that an agent
    can use it as a human does

SYNOPSIS
    in()      the app paints: a stream of frames, each the whole surface
    out()     an action lands on a control; the control's verdict decides
    verdict   := allow | wait(resolutions) | deny

DESCRIPTION
    An app built on atty has two sides and nothing else.  Through in() it
    paints its state for whoever is looking: a frame is the whole surface —
    text, values, and every control.  Through out() it receives actions —
    a click, a keystroke, a drop — on a control, from a human or an agent,
    indistinguishably.  Each control carries a verdict that says what
    happens when an agent's action lands on it.

    in() is a stream.  The app appends a full frame on every change.  The
    agent's look returns the head of the stream — the latest frame — and
    nothing older; what happened between two looks is gone, as on a screen.
    wait blocks until the head advances.

    The agent's tools are look, mouse and keyboard.  They are not atty:
    look reads in(), mouse and keyboard land on out().

VERDICT
    allow     the action proceeds; the next frame follows

    wait      the agent is stopped on the action until a human resolves it
              by one of the resolutions the control allows:
                continue   the frozen action proceeds
                refuse     it does not; the agent gets EINTR
                perform    the human does it themselves; the agent resumes
                           on the frame that results
              A control only a human may operate — a password field, a
              payment — allows perform alone.

    deny      never by an agent; EACCES; the agent tells the human

    Absent means wait.  Verdicts are static in the declaration; a runtime
    may raise one, never lower it.

HOLD
    A held action is frozen against the frame it was made on: that frame,
    that control, those values.  If the head has advanced when the human
    resolves it, the action is stale: EAGAIN, and the agent must look again.

INVARIANTS
    Nothing the app shows bypasses in(); nothing it accepts bypasses out().

    The app cannot tell whether a human or an agent acted.

    A frame is the whole surface: the agent never scrolls and never
    reconstructs from deltas.

CONFORMING TO
    An app conforms if it paints only through in(), accepts only through
    out(), and declares a verdict — or accepts wait — on every control.

    A runtime conforms if it keeps the head of every stream, wakes a waiting
    agent when it advances, stops the agent on wait uncatchably, runs a
    continued action frozen, and refuses a stale one.

NOT ATTY
    Instances, windows, open and close; delivery of "the head advanced";
    whether a control that leaves the app may do so (the gate's egress);
    the human present at the same surface — terminal mode, later.

ERRORS
    ENOENT    no such control in the current frame
    EACCES    denied
    EINTR     held, then refused
    EAGAIN    held, and the frame moved; look again

SEE ALSO
    control(5), aposix(7), gate(7), errno(3)
```
