// The claims, top down through the anatomy: applications, drivers, the gate,
// the kernel, then the hardware. Each is a
// title, one sentence, and three lines of mechanism read off the code; the
// page draws each one as a hero.
export type Claim = {
  id: string;
  title: string;
  body: string;
  mechanism: [string, string, string];
};

export const CLAIMS: Claim[] = [
  {
    id: "documentation",
    title: "Services as Searchable Documentation",
    body: "Every contract enters one corpus by a person's review and is served read-only. The agent finds it, reads it, then calls, citing what it read.",
    mechanism: [
      "openapi · sqlschema → compiled offline → pinned, hashed corpus",
      "staged → current, swapped whole when a person promotes it",
      "search → get_docs → the call cites the contract as refs",
    ],
  },
  {
    id: "protocols",
    title: "Protocols as Fixed Tools",
    body: "One grammar per protocol, never per service. The agent names a service and arguments; a URL, a host or a token is not something it can say.",
    mechanism: [
      "rest(source_id, method, endpoint, …) · postgres(source_id, statement, params)",
      "host ∈ allowed_hosts, checked on the resolved URL",
      "nine refusals, each decided before the wire",
    ],
  },
  {
    id: "credentials",
    title: "Model Blind to Credentials",
    body: "The system puts the secret on the wire itself. It never appears in a result, a record, a log or an error.",
    mechanism: [
      "credential_ref → acquire → present → place",
      "redacted in the envelope, the record, the log, the error",
      "401 → refresh and retry once, silently",
    ],
  },
  {
    id: "loop",
    title: "Event Loop for Incoming Requests, Security Built In",
    body: "Webhooks are verified before anything runs, routed by data, and reach the model only by escalation, under a budget.",
    mechanism: [
      "queued → inflight → done | parked",
      "the router matches by data alone; escalation is the model's only way in",
      "park never drops; every park names why",
    ],
  },
  {
    id: "sandbox",
    title: "Sandboxed Code Execution Only for Processing",
    body: "Python and bash run in a throwaway container with no network. Code computes; it never reaches out.",
    mechanism: [
      "a result too large for the window is staged as a file, whole",
      "container · no network · the session's files read-only",
      "python for compute, bash for shell",
    ],
  },
  {
    id: "doors",
    title: "Egress and Ingress to the World, Human-Gated",
    body: "Every crossing is world-facing, so security lives in the protocol, both ways. Services enter after a person reviews them, events after a person approves them. Every sign-in is yours.",
    mechanism: [
      "out: taint · approval · vault · wire",
      "in: identify · authenticate · freshness · normalize",
      "a subscription goes live only after you approve it",
    ],
  },
  {
    id: "memory",
    title: "Memory Architecture That Works Like Model Weights",
    body: "Facts and procedures are kept. Before every model call the kernel injects the nearest trusted memories into the view, unasked, so what it learned behaves like weights rather than a lookup.",
    mechanism: [
      "remember · recall · revise · forget",
      "the nearest trusted rows ride the request, never the transcript",
      "trust = procedure ∧ live ∧ ¬untrusted",
    ],
  },
  {
    id: "window",
    title: "Virtual Infinite Context Window",
    body: "Every result is named by its hash the moment it exists. The model pages its own window with pointer syscalls; the kernel folds nothing on its own.",
    mechanism: [
      "[#hash] on line one of every result",
      "fold · unfold · offload · read",
      "[kernel] notice at 80% fill, again every 5%",
    ],
  },
  {
    id: "brain",
    title: "One Brain",
    body: "Every turn, whether from the console, an escalated event, a spawned subtask or a timer, remembers into and recalls from one memories table. Two kinds of memory, facts and procedures, and everything the agent does is linked through them.",
    mechanism: [
      "one memories table · memory_type: fact | procedure",
      "every thread remembers into it and recalls from it",
      "the same rows the Memories page shows, and the injector reads",
    ],
  },
];
