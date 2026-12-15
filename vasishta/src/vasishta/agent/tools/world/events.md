The world can speak first. Two things make events, each under a label the user names:
  webhook: a service tells you when something happens on it.
  timer: the clock fires on a cron line of five fields, in UTC.
Each has one outcome for every event:
  notify: a fixed message to the user.
  action: your code runs with the event as JSON in $EVENT, under a mode: bypass may do anything, auto only reads, manual does nothing unasked.
  agent: the event comes back to this chat as event#, with the context you wrote; your answer reaches the user as a notification.
webhook makes the first; schedule, scheduled and unschedule make, list and remove the second. Each change asks the user.
Use agent only when an event needs judgment, and write its context as the whole task, with the document# and memory# it needs: this chat may be long past when it comes.
