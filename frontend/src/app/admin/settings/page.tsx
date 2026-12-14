// The settings leaf (General). One editable group, the console's own
// preferences, which the web face owns (localStorage): the chat view, with a
// live preview of what it changes (how the app looks is Appearance's); for the admin
// alone, who can sign in, listed from GET /users, with a form to add one (POST /users,
// add-user-form.tsx); then what the agent's server was booted with, reported
// read-only from GET /settings: the model, the embedder, the judge, the
// server, the database, the sandbox, the limits. Nothing here mutates the
// server; a value changes by editing its .env and restarting, said once over
// the group. Secrets arrive already masked (a …cdef tail, a present/absent
// bit, a DSN without its password), so no key is ever in the clear here.
import type { Metadata } from "next";
import { AgentError, listUsers, settings as readSettings, whoAmI, type Me, type Settings, type UserRow } from "@/lib/agent";
import { ErrorState } from "@/components/app/empty-state";
import { RetryButton } from "@/components/app/retry-button";
import { SettingsGroup, SettingsSection, ValueList, ValueRow } from "@/components/app/settings-section";
import { CopyButton } from "@/components/chat/tools/kit";
import { RecordLeaf } from "@/components/vasishta/record-leaf";
import { ChatPrefs } from "@/components/vasishta/chat-prefs";
import { ShortcutPrefs } from "@/components/vasishta/shortcut-prefs";
import { AddUserForm } from "@/components/vasishta/add-user-form";
import { LocalTime } from "@/components/vasishta/local-time";

export const metadata: Metadata = {
  title: "General · Settings · Vasishta",
  description: "How chats look in this browser, and how the agent's server is set up.",
};

// The config is the server's env; never prerender or cache.
export const dynamic = "force-dynamic";

const TAGLINE = "How chats look here, and how the agent’s server is set up.";

function Leaf({ children }: { children: React.ReactNode }) {
  return (
    <RecordLeaf name="General" tagline={TAGLINE}>
      {children}
    </RecordLeaf>
  );
}

/** The console's own preferences: the page's one editable block, shown
 *  whether or not the server answers. */
function ChatGroup() {
  return (
    <SettingsGroup title="This browser" note="Changes apply at once in every open chat.">
      <SettingsSection level={3} id="chat" title="Chat view" description="Choose what you see in your chats. The preview shows the result.">
        <ChatPrefs />
      </SettingsSection>
      <SettingsSection level={3} id="shortcuts" title="Keyboard shortcuts" description="Turn them all on or off, or one at a time. Ctrl / shows them anywhere.">
        <ShortcutPrefs />
      </SettingsSection>
    </SettingsGroup>
  );
}

/** Who can sign in, for the admin alone: everyone, the admin first, and the
 *  form that adds one. An end user sees nothing here. */
async function UsersGroup() {
  let users: UserRow[];
  let me: Me;
  try {
    me = await whoAmI();
    if (!me.admin) return null;
    users = await listUsers();
  } catch (error) {
    return (
      <SettingsGroup title="Users">
        <ErrorState
          title="Couldn’t load the users."
          message="The agent’s server didn’t answer. Try again in a moment."
          hint={error instanceof AgentError ? error.message : "the users couldn’t be read"}
          action={<RetryButton />}
        />
      </SettingsGroup>
    );
  }
  return (
    <SettingsGroup title="Users" note="You are the admin. You add each user with the password they sign in with; there is no changing it later.">
      <SettingsSection
        level={3}
        id="users"
        title="Who can sign in"
        description="Each user has their own chats, memories, credentials, timers and webhooks. Services are the server’s, for everyone."
      >
        <ValueList>
          {users.map((u) => (
            <ValueRow key={u.id} label={u.name}>
              <span className="font-mono text-xs">{u.username}</span>
              <span className="text-muted-foreground"> · {u.username === me.username ? "Admin" : "User"} · </span>
              <LocalTime seconds={Date.parse(u.created_at) / 1000} relative />
            </ValueRow>
          ))}
        </ValueList>
        <div className="mt-4">
          <AddUserForm />
        </div>
      </SettingsSection>
    </SettingsGroup>
  );
}

/** A masked secret: the tail the server sent, or "Not set". */
function Secret({ value }: { value: string | null }) {
  return value ? <span className="font-mono text-xs">{value}</span> : <NotSet />;
}

function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}

/** A value you would paste elsewhere: mono, with its copy button. */
function Copyable({ label, value }: { label: string; value: string }) {
  return (
    <ValueRow label={label} action={<CopyButton text={value} what={label.toLowerCase()} />}>
      <span className="font-mono text-xs">{value}</span>
    </ValueRow>
  );
}

const seconds = (n: number) => `${n}s`;
const chars = (n: number) => `${n.toLocaleString()} characters`;
const bytes = (n: number) => (n >= 1024 * 1024 ? `${Math.round(n / (1024 * 1024))} MB` : `${Math.round(n / 1024)} KB`);

export default async function SettingsPage() {
  let s: Settings;
  try {
    s = await readSettings();
  } catch (error) {
    return (
      <Leaf>
        <ChatGroup />
        <SettingsGroup title="Server">
          <ErrorState
            title="Couldn’t load the server’s settings."
            message="The agent’s server didn’t answer. Try again in a moment."
            hint={error instanceof AgentError ? error.message : "the settings couldn’t be read"}
            action={<RetryButton />}
          />
        </SettingsGroup>
      </Leaf>
    );
  }

  return (
    <Leaf>
      <ChatGroup />
      <UsersGroup />
      <SettingsGroup title="Server" note="Set on the agent’s server. To change a value, edit its .env and restart.">
        <SettingsSection level={3} id="model" title="Model" description="The model the agent uses, by its OpenRouter name.">
          <ValueList>
            <Copyable label="Model" value={s.model} />
            <ValueRow label="Key">
              <Secret value={s.model_key} />
            </ValueRow>
          </ValueList>
        </SettingsSection>
        <SettingsSection level={3} id="embedder" title="Embedder" description="Indexes a service’s docs when you install it.">
          <ValueList>
            <Copyable label="Model" value={s.embedder_model} />
            <Copyable label="URL" value={s.embedder_url} />
            <ValueRow label="Key">
              <Secret value={s.embedder_key} />
            </ValueRow>
          </ValueList>
        </SettingsSection>
        <SettingsSection level={3} id="judge" title="Judge" description="Checks each call against the docs it cites. Optional.">
          <ValueList>
            <ValueRow label="Model">
              <Secret value={s.judge_model} />
            </ValueRow>
            <ValueRow label="URL">
              <Secret value={s.judge_url} />
            </ValueRow>
            <ValueRow label="Key">
              <Secret value={s.judge_key} />
            </ValueRow>
          </ValueList>
        </SettingsSection>
        <SettingsSection level={3} id="server" title="Address" description="Where the server listens, and how vendors reach it.">
          <ValueList>
            <Copyable label="Public URL" value={s.public_url} />
            <Copyable label="Listens on" value={`${s.address}:${s.port}`} />
            <Copyable label="Files" value={s.files} />
            <Copyable label="Outputs" value={s.out} />
          </ValueList>
        </SettingsSection>
        <SettingsSection level={3} id="database" title="Database" description="Holds everything the agent keeps. The master key encrypts its secrets.">
          <ValueList>
            <Copyable label="Address" value={s.dsn} />
            <ValueRow label="Master key">{s.master_key ? "Set" : <NotSet />}</ValueRow>
          </ValueList>
        </SettingsSection>
        <SettingsSection level={3} id="sandbox" title="Sandbox" description="The container the agent runs code in.">
          <ValueList>
            <Copyable label="Container" value={s.sandbox} />
            <ValueRow label="Timeout">{seconds(s.sandbox_timeout_s)}</ValueRow>
            <ValueRow label="Output">{chars(s.sandbox_output_chars)}</ValueRow>
          </ValueList>
        </SettingsSection>
        <SettingsSection level={3} id="limits" title="Limits" description="The largest result, request, spec and event the server accepts.">
          <ValueList>
            <ValueRow label="Tool result">{chars(s.response_chars)}</ValueRow>
            <ValueRow label="Request body">{bytes(s.body_bytes)}</ValueRow>
            <ValueRow label="API spec">{bytes(s.spec_bytes)}</ValueRow>
            <ValueRow label="Event">{bytes(s.event_bytes)}</ValueRow>
          </ValueList>
        </SettingsSection>
      </SettingsGroup>
    </Leaf>
  );
}
