// An event's card, beside the block it was opened from: when, where, who, its
// meeting link, and Edit, Delete and a reply to an invitation.
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icons } from "@/lib/icons";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { REMINDERS, editable, hueOf, invited, nameOf, reminderOf, removable, repeatOf, repeats, timeOf, titleOf, type Item } from "./event";
import type { Attendee, Event, Reply } from "./google";

const SAID: Record<Reply, string> = { accepted: "Going", declined: "Not going", tentative: "Maybe", needsAction: "Not replied" };
const REPLIES: [Reply, string][] = [
  ["accepted", "Yes"],
  ["declined", "No"],
  ["tentative", "Maybe"],
];

/** A description as text: Google's own editor writes it as HTML. */
function words(html: string): string {
  const page = new DOMParser().parseFromString(html.replaceAll("\n", "<br>"), "text/html");
  page.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  page.querySelectorAll("p, li, div").forEach((block) => block.append("\n"));
  return (page.body.textContent ?? "").trim();
}

function Meeting({ event }: { event: Event }) {
  const router = useRouter();
  const meeting = event.conferenceData;
  if (!meeting) return null;
  const video = meeting.entryPoints?.find((e) => e.entryPointType === "video");
  const status = meeting.createRequest?.status?.statusCode;
  return (
    <div className="gc-fact">
      <Icons.Video />
      <div>
        <p>{meeting.conferenceSolution?.name ?? "Google Meet"}</p>
        {video ? (
          <Button variant="link" className="gc-link" onClick={() => router.push(video.uri)}>
            {video.label ?? video.uri}
          </Button>
        ) : (
          <p className="gc-dim">{status === "failure" ? "Google couldn’t create the link." : status === "pending" ? "Creating the link…" : "No video link."}</p>
        )}
      </div>
    </div>
  );
}

const guest = (a: Attendee) => (a.self ? "You" : (a.displayName ?? a.email));

export function Card({
  item,
  recurrence,
  at,
  busy,
  onClose,
  onEdit,
  onDelete,
  onReply,
}: {
  item: Item;
  /** A repeating event's rule, once its series is read. */
  recurrence: string[] | undefined;
  at: DOMRect;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReply: (reply: Reply) => void;
}) {
  const { event, calendar } = item;
  const mine = invited(event);
  const guests = event.attendees ?? [];
  const about = event.description ? words(event.description) : "";
  return (
    <Popover open onOpenChange={(open) => (open ? undefined : onClose())}>
      <PopoverAnchor virtualRef={{ current: { getBoundingClientRect: () => at } }} />
      <PopoverContent side="right" align="start" sideOffset={8} collisionPadding={8} className="gc-card" aria-label={titleOf(item)}>
        <div className="gc-acts">
          {busy ? <Working label="Saving" className="gc-busy" /> : null}
          {editable(item) ? (
            <Button variant="ghost" className="gc-icon" aria-label="Edit event" disabled={busy} onClick={onEdit}>
              <Icons.Edit />
            </Button>
          ) : null}
          {removable(item) ? (
            <Button variant="ghost" className="gc-icon" aria-label="Delete event" disabled={busy} onClick={onDelete}>
              <Icons.Delete />
            </Button>
          ) : null}
          <Button variant="ghost" className="gc-icon" aria-label="Close" onClick={onClose}>
            <Icons.Close />
          </Button>
        </div>
        <div className="gc-fact">
          <span className="gc-dot" style={{ "--c": hueOf(item) } as CSSProperties} />
          <div>
            <h2>{titleOf(item)}</h2>
            <p>{timeOf(item)}</p>
            {recurrence ? <p className="gc-dim">{repeats(item.from)[repeatOf(recurrence, item.from)]}</p> : null}
          </div>
        </div>
        <Meeting event={event} />
        {event.location ? (
          <div className="gc-fact">
            <Icons.Map />
            <p>{event.location}</p>
          </div>
        ) : null}
        {guests.length ? (
          <div className="gc-fact">
            <Icons.User />
            <div>
              <p>{guests.length === 1 ? "1 guest" : `${guests.length} guests`}</p>
              <ul>
                {guests.map((a) => (
                  <li key={a.email}>
                    {guest(a)} <span className="gc-dim">{a.organizer ? "Organiser" : SAID[a.responseStatus ?? "needsAction"]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        {about ? (
          <div className="gc-fact">
            <Icons.FileText />
            <p className="gc-lines">{about}</p>
          </div>
        ) : null}
        <div className="gc-fact">
          <Icons.Notifications />
          <p>{reminderOf(event) === "custom" ? "Its own reminders" : reminderOf(event) === "default" ? "Calendar’s default reminder" : REMINDERS[reminderOf(event)]}</p>
        </div>
        <div className="gc-fact">
          <Icons.Schedule />
          <p>
            {nameOf(calendar)}
            {event.visibility === "private" ? ", private" : ""}
            {event.transparency === "transparent" ? ", shown as free" : ""}
          </p>
        </div>
        {mine ? (
          <div className="gc-rsvp">
            <span>Going?</span>
            {REPLIES.map(([reply, label]) => (
              <Button key={reply} variant="ghost" className="gc-pill" disabled={busy} aria-pressed={mine.responseStatus === reply} onClick={() => onReply(reply)}>
                {label}
              </Button>
            ))}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
