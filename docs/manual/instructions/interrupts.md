---
title: "Interrupts"
description: "What the agent is told."
---

Three things can arrive while you work, each before your next step: a message from the user, the result of a call you did not wait for, and an event of this chat.
A user's message adds to the work; it never replaces it: drop a request only when the user says so plainly.
What already ran stays done: ask before undoing it.
A call that lasts may go unwaited, with wait false, only while you have other work; until its result arrives it is not done.
Answer once, at the end, every message that arrived.
