"use client";

// GitHub, the github package's app (apps/build.ts bundles it), laid out as GitHub's own pages are, in the desktop's
// style. A header with the mark and where you are (owner / repo); down the left
// your repositories, newest pushed first, with a filter. A repository opens on
// its issues: the Open / Closed switch across a bordered list, each row its
// state glyph, its title and labels in their own colours, who opened it and
// when, and its comment count (`?repo=owner/name&state=closed`). An issue reads
// as GitHub's timeline: the title and number, the state pill, then each comment
// in a bordered box under its author's avatar, and the box to comment (`&issue=n`).
// A new issue is a title and a description (`&issue=new`). Every read and every
// write is one call of the agent's own rest tool (rest.ts), so the app never
// holds a token; a GitHub that is not connected yet says so and opens it in Services.
// A repository's or an issue's right-click menu opens it here or on github.com,
// copies its link, or asks about it in a new chat.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Menu, type MenuItem } from "@/components/app/menu";
import { askHref, copyLink } from "@/components/app/link-menu";
import { useOpenHref } from "@/components/os/open";
import { UNCONNECTED, rest } from "@/components/os/apps/rest";

const SERVICE = "github";
const HOME = "/github";

type User = { login: string; avatar_url: string };
type Repo = { id: number; html_url: string; full_name: string; name: string; owner: User; private: boolean; description: string | null; open_issues_count: number; language: string | null; stargazers_count: number; pushed_at: string };
type Label = { id: number; name: string; color: string };
type Issue = { number: number; html_url: string; title: string; body: string | null; state: "open" | "closed"; user: User; created_at: string; comments: number; labels: Label[]; pull_request?: object };
type Comment = { id: number; body: string; user: User; created_at: string };

const at = (repo: string, more: Record<string, string> = {}) => {
  const q = new URLSearchParams({ repo, ...more });
  return `${HOME}?${q}`;
};
const parts = (repo: string) => {
  const [owner = "", name = ""] = repo.split("/");
  return { owner, repo: name };
};

/** A repository's or an issue's right-click menu: `href` in the app, `web` its github.com page, `draft` what to ask. */
function useMenu() {
  const router = useRouter();
  const go = useOpenHref();
  return (href: string, web: string, draft: string): MenuItem[] => [
    { label: "Open", primary: true, onSelect: () => router.push(href) },
    { label: "Open on the web", onSelect: () => void window.open(web, "_blank", "noopener") },
    "rule",
    copyLink("Copy link", href),
    { label: "Ask in a new chat", onSelect: () => go(askHref(draft)) },
  ];
}
const repoDraft = (r: Repo) => `About the GitHub repository ${r.full_name}: `;

/** How long ago, as GitHub words it. */
function ago(when: string): string {
  const minutes = Math.round((Date.now() - Date.parse(when)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return `on ${new Date(when).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

/** A user's avatar, round, from GitHub's own image. */
function Avatar({ user, size = "size-5" }: { user: User; size?: string }) {
  return <span aria-hidden style={{ backgroundImage: `url(${user.avatar_url}&s=64)` }} className={cn("inline-block shrink-0 rounded-full bg-secondary bg-cover", size)} />;
}

/** A label in its own colour, as GitHub draws it on a dark page. */
function LabelPill({ label }: { label: Label }) {
  const style: CSSProperties = { color: `#${label.color}`, borderColor: `#${label.color}66`, backgroundColor: `#${label.color}26` };
  return (
    <span style={style} className="rounded-full border px-2 text-xs leading-5 font-medium">
      {label.name}
    </span>
  );
}

export function GitHubApp() {
  const router = useRouter();
  const search = useSearchParams();
  const repo = search?.get("repo") ?? null;
  const issue = search?.get("issue") ?? null;
  const state = search?.get("state") === "closed" ? "closed" : "open";
  const [me, setMe] = useState<User | null>(null);
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [filter, setFilter] = useState("");
  const [trouble, setTrouble] = useState<{ connect: boolean; message: string } | null>(null);
  const menu = useMenu();

  useEffect(() => {
    let alive = true;
    void (async () => {
      const who = await rest<User>(SERVICE, "See which GitHub account this is", "GET", "/user");
      if (!alive) return;
      if (!who.ok) return setTrouble({ connect: UNCONNECTED.has(who.refusal ?? "") || who.status === 401, message: who.message });
      setMe(who.body);
      const listed = await rest<Repo[]>(SERVICE, "List my repositories, latest pushed first", "GET", "/user/repos", {
        query: { sort: "pushed", per_page: "50" },
      });
      if (!alive) return;
      if (!listed.ok) return setTrouble({ connect: false, message: listed.message });
      setRepos(listed.body);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (trouble) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-secondary [&_svg]:size-7">
          <Mark slug={SERVICE} />
        </span>
        <p className="text-lg font-semibold">{trouble.connect ? "GitHub isn’t connected yet" : "Couldn’t reach GitHub"}</p>
        <p className="max-w-md text-ui text-muted-foreground">{trouble.message}</p>
        {trouble.connect ? (
          <Button className="bg-success text-background hover:bg-success/90" onClick={() => router.push(`/applications?open=${SERVICE}`)}>
            Connect GitHub
          </Button>
        ) : null}
      </div>
    );
  }

  const shown = repos?.filter((r) => r.full_name.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* GitHub's header: the mark, then where you are. */}
      <header className="flex h-14 shrink-0 items-center gap-3 bg-inset px-4 shadow-[inset_0_-1px_0_0_var(--border)]">
        <Button variant="ghost" size="icon-sm" aria-label="GitHub home" onClick={() => router.push(HOME)} className="rounded-full [&_svg]:size-7">
          <Mark slug={SERVICE} />
        </Button>
        <nav aria-label="Where" className="flex min-w-0 items-center gap-1 text-ui">
          {repo ? (
            <>
              <span className="truncate text-muted-foreground">{parts(repo).owner}</span>
              <span className="text-faint">/</span>
              <Button variant="ghost" size="xs" onClick={() => router.push(at(repo))} className="truncate px-1.5 font-semibold">
                {parts(repo).repo}
              </Button>
            </>
          ) : (
            <span className="font-semibold">Dashboard</span>
          )}
        </nav>
        <span className="flex-1" />
        {me ? <Avatar user={me} size="size-8" /> : null}
      </header>
      <div className="flex min-h-0 flex-1">
        <aside aria-label="Repositories" className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto p-4 shadow-[1px_0_0_0_var(--border)]">
          <div className="flex items-center justify-between">
            <h2 className="text-ui font-semibold">Top repositories</h2>
          </div>
          <Input aria-label="Find a repository" placeholder="Find a repository…" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8" />
          {repos === null ? <Working /> : null}
          <div className="flex flex-col">
            {shown?.map((r) => (
              <Menu key={r.id} label={r.full_name} items={menu(at(r.full_name), r.html_url, repoDraft(r))}>
                <Button
                  variant="ghost"
                  onClick={() => router.push(at(r.full_name))}
                  aria-current={r.full_name === repo ? "page" : undefined}
                  className={cn("h-8 justify-start gap-2 px-1.5 font-normal", r.full_name === repo && "bg-wash")}
                >
                  <Avatar user={r.owner} />
                  <span className="truncate font-semibold">{r.full_name}</span>
                  {r.private ? <Icons.Locked className="ml-auto size-3.5 text-faint" /> : null}
                </Button>
              </Menu>
            ))}
          </div>
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto">
          {!repo ? (
            <Dashboard repos={repos} />
          ) : issue === "new" ? (
            <NewIssue key={repo} repo={repo} />
          ) : issue ? (
            <Thread key={`${repo}#${issue}`} repo={repo} number={Number(issue)} />
          ) : (
            <Issues key={`${repo}:${state}`} repo={repo} state={state} />
          )}
        </main>
      </div>
    </div>
  );
}

/** With no repository open: your repositories as GitHub's cards, each with its line, language and stars. */
function Dashboard({ repos }: { repos: Repo[] | null }) {
  const router = useRouter();
  const menu = useMenu();
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">Your repositories</h1>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3">
        {repos?.slice(0, 12).map((r) => (
          <Menu key={r.id} label={r.full_name} items={menu(at(r.full_name), r.html_url, repoDraft(r))}>
            <Button
              variant="ghost"
              onClick={() => router.push(at(r.full_name))}
              className="h-auto flex-col items-stretch gap-2 rounded-md border border-border p-4 text-left font-normal whitespace-normal hover:bg-wash"
            >
              <span className="flex items-center gap-2">
                <Icons.Repository className="size-4 text-muted-foreground" />
                <span className="truncate font-semibold text-info">{r.name}</span>
                <span className="ml-auto rounded-full border border-border px-2 text-xs text-muted-foreground">{r.private ? "Private" : "Public"}</span>
              </span>
              <span className="line-clamp-2 min-h-10 text-xs text-muted-foreground">{r.description ?? "No description"}</span>
              <span className="flex items-center gap-4 text-xs text-muted-foreground">
                {r.language ? <span>{r.language}</span> : null}
                <span>★ {r.stargazers_count}</span>
                <span>Updated {ago(r.pushed_at)}</span>
              </span>
            </Button>
          </Menu>
        ))}
      </div>
    </div>
  );
}

/** A repository's issues and pull requests, open or closed, as GitHub's bordered list. */
function Issues({ repo, state }: { repo: string; state: "open" | "closed" }) {
  const router = useRouter();
  const menu = useMenu();
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void rest<Issue[]>(SERVICE, `List the ${state} issues in ${repo}`, "GET", "/repos/{owner}/{repo}/issues", {
      path: parts(repo),
      query: { state, per_page: "50" },
    }).then((got) => {
      if (!alive) return;
      if (got.ok) setIssues(got.body);
      else setProblem(got.message);
    });
    return () => {
      alive = false;
    };
  }, [repo, state]);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <span className="flex items-center gap-2 border-b-2 border-foreground px-1 pb-3 -mb-3.5 text-ui font-semibold">
          <Icons.Issue className="size-4" />
          Issues
        </span>
        <span className="flex-1" />
        <Button size="sm" className="bg-success text-background hover:bg-success/90" onClick={() => router.push(at(repo, { issue: "new" }))}>
          New issue
        </Button>
      </div>
      {problem ? <p className="text-ui text-danger">{problem}</p> : null}
      <div className="overflow-hidden rounded-md border border-border">
        <div className="flex items-center gap-4 bg-card px-4 py-3 text-ui">
          {(["open", "closed"] as const).map((s) => (
            <Button
              key={s}
              variant="ghost"
              size="xs"
              onClick={() => router.replace(at(repo, s === "closed" ? { state: "closed" } : {}))}
              className={cn("gap-1.5 px-1 hover:bg-transparent", s === state ? "font-semibold text-foreground" : "text-muted-foreground")}
            >
              {s === "open" ? <Icons.Issue /> : <Icons.Check />}
              {s === "open" ? "Open" : "Closed"}
            </Button>
          ))}
        </div>
        {issues === null && !problem ? (
          <span className="block border-t border-border p-4">
            <Working />
          </span>
        ) : null}
        {issues?.length === 0 ? (
          <p className="border-t border-border p-10 text-center text-ui text-muted-foreground">There aren’t any {state} issues.</p>
        ) : null}
        {issues?.map((i) => (
          <Menu key={i.number} label={`#${i.number}`} items={menu(at(repo, { issue: String(i.number) }), i.html_url, `About ${repo}#${i.number}, “${i.title}”: `)}>
            <Button
              variant="ghost"
              onClick={() => router.push(at(repo, { issue: String(i.number) }))}
              className="h-auto w-full items-start justify-start gap-3 rounded-none border-t border-border px-4 py-2.5 text-left font-normal whitespace-normal hover:bg-wash"
            >
              <span className={cn("mt-1 shrink-0 [&_svg]:size-4", i.state === "open" ? "text-success" : "text-paused")}>
                {i.pull_request ? <Icons.Repository /> : i.state === "open" ? <Icons.Issue /> : <Icons.Check />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-read font-semibold">{i.title}</span>
                  {i.labels.map((l) => (
                    <LabelPill key={l.id} label={l} />
                  ))}
                </span>
                <span className="text-xs text-muted-foreground">
                  #{i.number} {i.state === "open" ? "opened" : "closed"} {ago(i.created_at)} by {i.user.login}
                </span>
              </span>
              {i.comments ? (
                <span className="mt-1 flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
                  <Icons.Chat className="size-3.5" />
                  {i.comments}
                </span>
              ) : null}
            </Button>
          </Menu>
        ))}
      </div>
    </div>
  );
}

/** One issue or pull request as GitHub's timeline: the title, the state, each comment in its box, and the box to comment. */
function Thread({ repo, number }: { repo: string; number: number }) {
  const [issue, setIssue] = useState<Issue | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const where = { ...parts(repo), issue_number: String(number) };

  const read = useCallback(async () => {
    const [one, said] = await Promise.all([
      rest<Issue>(SERVICE, `Read #${number} in ${repo}`, "GET", "/repos/{owner}/{repo}/issues/{issue_number}", { path: where }),
      rest<Comment[]>(SERVICE, `Read the comments on #${number} in ${repo}`, "GET", "/repos/{owner}/{repo}/issues/{issue_number}/comments", {
        path: where,
        query: { per_page: "100" },
      }),
    ]);
    if (!one.ok) return setProblem(one.message);
    setIssue(one.body);
    if (said.ok) setComments(said.body);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `where` is rebuilt from repo and number
  }, [repo, number]);

  useEffect(() => {
    const first = setTimeout(read);
    return () => clearTimeout(first);
  }, [read]);

  const comment = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const sent = await rest<Comment>(SERVICE, `Comment on #${number} in ${repo}`, "POST", "/repos/{owner}/{repo}/issues/{issue_number}/comments", { path: where, body: { body } });
    setSending(false);
    if (!sent.ok) return setProblem(sent.message);
    setDraft("");
    await read();
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5 p-6">
      {issue ? (
        <div className="flex flex-col gap-2 border-b border-border pb-4">
          <h1 className="text-2xl">
            {issue.title} <span className="font-light text-muted-foreground">#{issue.number}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-ui text-muted-foreground">
            <span className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 font-medium text-background [&_svg]:size-4", issue.state === "open" ? "bg-success" : "bg-paused")}>
              {issue.state === "open" ? <Icons.Issue /> : <Icons.Check />}
              {issue.state === "open" ? "Open" : "Closed"}
            </span>
            <span>
              <span className="font-semibold text-foreground">{issue.user.login}</span> opened this {issue.pull_request ? "pull request" : "issue"} {ago(issue.created_at)} · {issue.comments} comment
              {issue.comments === 1 ? "" : "s"}
            </span>
          </div>
          {issue.labels.length ? (
            <div className="flex flex-wrap gap-1.5">
              {issue.labels.map((l) => (
                <LabelPill key={l.id} label={l} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {problem ? <p className="text-ui text-danger">{problem}</p> : null}
      {issue === null && !problem ? <Working /> : null}
      {issue ? (
        <Box user={issue.user} when={issue.created_at}>
          {issue.body || <span className="text-muted-foreground italic">No description provided.</span>}
        </Box>
      ) : null}
      {comments.map((c) => (
        <Box key={c.id} user={c.user} when={c.created_at}>
          {c.body}
        </Box>
      ))}
      {issue ? (
        <form
          className="flex gap-3 border-t border-border pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void comment();
          }}
        >
          <span className="hidden sm:block">{issue ? <Avatar user={issue.user} size="size-10" /> : null}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-md border border-border p-2">
            <Textarea aria-label="Add a comment" placeholder="Add your comment here…" value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-28" />
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={!draft.trim() || sending} className="bg-success text-background hover:bg-success/90">
                Comment
              </Button>
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** One post in the timeline: the avatar beside a bordered box, its header naming who and when. */
function Box({ user, when, children }: { user: User; when: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="hidden sm:block">
        <Avatar user={user} size="size-10" />
      </span>
      <article className="min-w-0 flex-1 overflow-hidden rounded-md border border-border">
        <header className="flex items-center gap-1.5 border-b border-border bg-card px-4 py-2 text-ui text-muted-foreground">
          <span className="font-semibold text-foreground">{user.login}</span>
          commented {ago(when)}
        </header>
        <div className="px-4 py-3 text-ui break-words whitespace-pre-wrap">{children}</div>
      </article>
    </div>
  );
}

/** A new issue, as GitHub's form: a title, a description, and Submit new issue. */
function NewIssue({ repo }: { repo: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const open = async () => {
    if (!title.trim() || sending) return;
    setSending(true);
    const made = await rest<Issue>(SERVICE, `Open an issue in ${repo}: ${title.trim()}`, "POST", "/repos/{owner}/{repo}/issues", {
      path: parts(repo),
      body: { title: title.trim(), body },
    });
    setSending(false);
    if (!made.ok) return setProblem(made.message);
    router.replace(at(repo, { issue: String(made.body.number) }));
  };
  return (
    <form
      className="mx-auto flex max-w-4xl flex-col gap-4 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void open();
      }}
    >
      <h1 className="border-b border-border pb-3 text-xl font-semibold">Create new issue</h1>
      <div className="flex flex-col gap-3 rounded-md border border-border p-4">
        <Input aria-label="Title" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-10" />
        <Textarea aria-label="Description" placeholder="Type your description here…" value={body} onChange={(e) => setBody(e.target.value)} className="min-h-48" />
        {problem ? <p className="text-ui text-danger">{problem}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => router.push(at(repo))}>
            Cancel
          </Button>
          <Button type="submit" disabled={!title.trim() || sending} className="bg-success text-background hover:bg-success/90">
            Submit new issue
          </Button>
        </div>
      </div>
    </form>
  );
}
