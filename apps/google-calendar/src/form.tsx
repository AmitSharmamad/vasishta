// The form an event is made or changed in: its title and times, repeats, guests
// and a free time for them, a Meet link, and how it shows.
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { entered } from "./ask";
import { HUES, REMINDERS, nameOf, repeats, retimed, tint, writable, type Draft } from "./event";
import { busy, type Calendar } from "./google";
import { add, clock, date, dayOf, gap, minutes, minutesOf, said, weekday } from "./time";

/** Free times are looked for in working hours, Monday to Friday, over two weeks, and three are offered. */
const WORK = { from: 9 * 60, to: 17 * 60, days: 14, offered: 3, step: 30 };
/** A free time for an all-day draft, which has no length of its own. */
const USUAL = 60;

type Slot = { day: string; a: number; b: number };
type Found = { slots: Slot[]; unseen: string[] } | { problem: string };

/** The first times everyone is free, and the guests whose calendars Google won't show. */
async function free(draft: Draft, was: Draft | null, calendars: Calendar[]): Promise<Found> {
  const now = new Date();
  const first = draft.from < dayOf(now) ? dayOf(now) : draft.from;
  const own = calendars.filter((c) => c.accessRole === "owner").map((c) => c.id);
  const got = await busy([...new Set([...own, ...draft.guests])], first, add(first, WORK.days));
  if (!got.ok) return { problem: got.message };
  const start = was && date(was.from, minutes(was.a)).getTime();
  // The event being changed does not stand in its own way.
  const taken = Object.values(got.data.calendars)
    .flatMap((c) => c.busy ?? [])
    .map((b) => [Date.parse(b.start), Date.parse(b.end)] as const)
    .filter(([s, e]) => !(was && s === start && e === date(was.to, minutes(was.b)).getTime()));
  const length = draft.all ? USUAL : Math.round((date(draft.to, minutes(draft.b)).getTime() - date(draft.from, minutes(draft.a)).getTime()) / 60_000);
  const slots: Slot[] = [];
  for (let i = 0; i < WORK.days; i += 1) {
    const day = add(first, i);
    if (weekday(day) > 4) continue;
    let a = WORK.from;
    while (a + length <= WORK.to && slots.length < WORK.offered) {
      const s = date(day, a).getTime();
      const e = date(day, a + length).getTime();
      const open = s > now.getTime() && !taken.some(([p, q]) => s < q && e > p);
      if (open) slots.push({ day, a, b: a + length });
      a += open ? Math.ceil(length / WORK.step) * WORK.step : WORK.step;
    }
  }
  return { slots, unseen: draft.guests.filter((g) => got.data.calendars[g]?.errors?.length) };
}

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="gc-f">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

function Choose({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger id={id}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {options.map(([key, text]) => (
              <SelectItem key={key} value={key}>
                {text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

function Check({ checked, disabled = false, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="gc-check">
      <Checkbox checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on === true)} />
      {children}
    </label>
  );
}

/** Whether the text is an address an invitation can go to. */
function address(text: string): boolean {
  const [name, host, ...more] = text.split("@");
  return !!name && !!host && !more.length && host.includes(".") && !text.includes(" ");
}

/** What is wrong with the draft's times, if anything. */
function wrong(d: Draft): string | null {
  if (!d.from || !d.to || (!d.all && (!d.a || !d.b))) return "Enter a date and time.";
  if (d.to < d.from || (!d.all && d.to === d.from && d.b <= d.a)) return "The end must be after the start.";
  if (d.repeat === "weekday" && weekday(d.from) > 4) return "Start on a weekday, or choose another repeat.";
  return null;
}

const meetsOn = (c: Calendar | undefined) => c?.conferenceProperties?.allowedConferenceSolutionTypes?.includes("hangoutsMeet") ?? false;

/** The guests, each with a way to take them off, and the box to add one. */
function Guests({ guests, text, onText, onAdd, onDrop }: { guests: string[]; text: string; onText: (text: string) => void; onAdd: () => void; onDrop: (email: string) => void }) {
  return (
    <Field label="Guests">
      {(id) => (
        <>
          <div className="gc-add">
            <Input
              id={id}
              inputMode="email"
              autoComplete="off"
              placeholder="Email address"
              value={text}
              onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                onAdd();
              }}
            />
            <Button type="button" variant="ghost" className="gc-btn" aria-label="Add guest" onClick={onAdd}>
              Add
            </Button>
          </div>
          <ul className="gc-who" aria-label="Guests added">
            {guests.map((email) => (
              <li key={email}>
                <span>{email}</span>
                <Button type="button" variant="ghost" className="gc-icon" aria-label={`Remove ${email}`} onClick={() => onDrop(email)}>
                  <Icons.Close />
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Field>
  );
}

export function Form({
  was,
  start,
  calendars,
  save,
  onClose,
}: {
  /** The event as it is, for one being changed. */
  was: Draft | null;
  start: Draft;
  calendars: Calendar[];
  /** Saves the draft; what went wrong comes back, and the form stays open on it. */
  save: (draft: Draft, send: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(start);
  /** The last whole start, which the end keeps its distance from while a new one is half typed. */
  const [began, setBegan] = useState({ from: start.from, a: start.a });
  const [mail, setMail] = useState("");
  const [send, setSend] = useState(true);
  const [found, setFound] = useState<Found | "looking" | null>(null);
  /** The draft the free times were looked for; they go once its times or guests are others. */
  const [asked, setAsked] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // What was wrong is said of the draft as it was, so a change takes it away.
  const set = (part: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...part }));
    setProblem(null);
  };
  /** A new start moves the end with it, so the event keeps its length. */
  const begin = (part: Partial<typeof began>) => {
    const next = { from: draft.from, a: draft.a, ...part };
    if (!next.from || !next.a) return set(part);
    setBegan(next);
    if (!draft.to || !draft.b) return set(part);
    const end = date(add(draft.to, gap(began.from, next.from)), minutes(draft.b) + minutes(next.a) - minutes(began.a));
    set({ ...part, to: dayOf(end), b: clock(minutesOf(end)) });
  };
  /** A timed event that ends at midnight ends on the next day, an all-day one on its own. */
  const whole = (all: boolean) => set({ all, ...(draft.b === "00:00" && draft.to && (!all || draft.to > draft.from) ? { to: add(draft.to, all ? -1 : 1) } : {}) });

  const calendar = calendars.find((c) => c.id === draft.calendar);
  const meets = meetsOn(calendar);
  const told = draft.guests.length > 0 || (was?.guests.length ?? 0) > 0 || address(mail.trim());
  const times = found && found !== "looking" && !retimed(draft, asked) && draft.guests === asked.guests ? found : null;

  /** The draft with the address still in the box taken as a guest; none when it is not one. */
  const withGuest = (): Draft | null => {
    const email = mail.trim().toLowerCase();
    if (!email) return draft;
    if (!address(email)) {
      setProblem("Enter a full email address for the guest.");
      return null;
    }
    const next = { ...draft, guests: draft.guests.includes(email) ? draft.guests : [...draft.guests, email] };
    setDraft(next);
    setMail("");
    setProblem(null);
    return next;
  };

  const look = async () => {
    const ready = withGuest();
    if (!ready) return;
    const fault = wrong(ready);
    if (fault) return setProblem(fault);
    setProblem(null);
    setAsked(ready);
    setFound("looking");
    setFound(await free(ready, was, calendars));
  };

  const submit = async () => {
    if (saving) return;
    const ready = withGuest();
    if (!ready) return;
    const fault = wrong(ready);
    if (fault) return setProblem(fault);
    setProblem(null);
    setSaving(true);
    const failed = await save(ready, send && (told || ready.guests.length > 0));
    setSaving(false);
    setProblem(failed);
  };

  const day = draft.from || start.from;
  const names = repeats(day);
  return (
    <Dialog open onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <DialogContent className="gc-form" showCloseButton={false} aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
        <div className="gc-sheet" onKeyDown={entered(() => void submit())}>
          <div className="gc-body">
            <DialogTitle>{was ? "Edit event" : "New event"}</DialogTitle>
            <Field label="Title">{(id) => <Input id={id} className="big" placeholder="Add title" autoComplete="off" value={draft.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
            <div className={cn("gc-four", draft.all && "all")}>
              <Field label="Start date">
                {(id) => <Input id={id} type="date" value={draft.from} onChange={(e) => begin({ from: e.target.value })} />}
              </Field>
              {draft.all ? null : (
                <>
                  <Field label="Start time">{(id) => <Input id={id} type="time" value={draft.a} onChange={(e) => begin({ a: e.target.value })} />}</Field>
                  <Field label="End time">{(id) => <Input id={id} type="time" value={draft.b} onChange={(e) => set({ b: e.target.value })} />}</Field>
                </>
              )}
              <Field label="End date">{(id) => <Input id={id} type="date" value={draft.to} onChange={(e) => set({ to: e.target.value })} />}</Field>
            </div>
            <div className="gc-two">
              <Check checked={draft.all} onChange={whole}>
                All day
              </Check>
              <Choose
                label="Repeat"
                value={draft.repeat}
                options={Object.entries(names).filter(([key]) => key !== "custom" || was?.repeat === "custom")}
                onChange={(repeat) => set({ repeat: repeat as Draft["repeat"] })}
              />
            </div>
            <Guests
              guests={draft.guests}
              text={mail}
              onText={(text) => {
                setMail(text);
                setProblem(null);
              }}
              onAdd={() => void withGuest()}
              onDrop={(email) => set({ guests: draft.guests.filter((g) => g !== email) })}
            />
            <div>
              <Button type="button" variant="ghost" className="gc-pill" disabled={found === "looking"} onClick={() => void look()}>
                {found === "looking" ? <Working /> : null}
                Find a free time
              </Button>
              {times ? (
                <div className="gc-slots" role="status">
                  {"problem" in times ? <p>{times.problem}</p> : null}
                  {"slots" in times
                    ? times.slots.map((s) => (
                        <Button
                          key={`${s.day} ${s.a}`}
                          type="button"
                          variant="ghost"
                          className="gc-pill"
                          onClick={() => {
                            set({ all: false, from: s.day, to: s.day, a: clock(s.a), b: clock(s.b) });
                            setBegan({ from: s.day, a: clock(s.a) });
                            setFound(null);
                          }}
                        >
                          {said(s.day, { weekday: "short", day: "numeric", month: "short" })}, {clock(s.a)} to {clock(s.b)}
                        </Button>
                      ))
                    : null}
                  {"slots" in times && !times.slots.length ? <p>No free time in working hours in the next two weeks.</p> : null}
                  {"slots" in times ? times.unseen.map((email) => <p key={email}>Can’t see {email}’s calendar, so these times may not suit them.</p>) : null}
                </div>
              ) : null}
            </div>
            <div>
              <Check checked={draft.meet} disabled={!meets && !draft.meet} onChange={(meet) => set({ meet })}>
                {was?.meet ? "Video meeting link" : "Add a Google Meet link"}
              </Check>
              {meets || draft.meet ? null : <p className="gc-why">This calendar can’t create Meet links.</p>}
            </div>
            {told ? (
              <Check checked={send} onChange={setSend}>
                {was ? "Tell guests by email" : "Send invitations to guests by email"}
              </Check>
            ) : null}
            <Field label="Location">{(id) => <Input id={id} autoComplete="off" value={draft.location} onChange={(e) => set({ location: e.target.value })} />}</Field>
            <Field label="Description">{(id) => <Textarea id={id} value={draft.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
            <div className="gc-two">
              <Choose label="Calendar" value={draft.calendar} options={writable(calendars).map((c) => [c.id, nameOf(c)])} onChange={(id) => set({ calendar: id, meet: draft.meet && (!!was?.meet || meetsOn(calendars.find((c) => c.id === id))) })} />
              <Choose label="Reminder" value={draft.reminder} options={Object.entries(REMINDERS).filter(([key]) => key !== "custom" || was?.reminder === "custom")} onChange={(reminder) => set({ reminder })} />
              <Choose label="Show as" value={draft.free ? "free" : "busy"} options={[["busy", "Busy"], ["free", "Free"]]} onChange={(as) => set({ free: as === "free" })} />
              <Choose
                label="Visibility"
                value={draft.visibility}
                options={[["default", "Calendar default"], ["public", "Public"], ["private", "Private"]]}
                onChange={(visibility) => set({ visibility })}
              />
            </div>
            <div>
              <span className="gc-label">Colour</span>
              <div className="gc-hues" role="radiogroup" aria-label="Colour">
                {([["", "Calendar colour", tint(calendar)], ...HUES] as const).map(([id, name, colour]) => (
                  <Input key={id} type="radio" name="hue" aria-label={name} title={name} style={{ "--c": colour } as CSSProperties} checked={draft.hue === id} onChange={() => set({ hue: id })} />
                ))}
              </div>
            </div>
          </div>
          <div className="gc-end">
            <p className="gc-bad" role="alert">
              {problem}
            </p>
            <Button type="button" variant="ghost" className="gc-btn" disabled={saving} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" className="gc-btn" disabled={saving} onClick={() => void submit()}>
              {saving ? <Working label="Saving" /> : null}
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
