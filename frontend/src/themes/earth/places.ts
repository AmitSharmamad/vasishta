// Where everything stands in each view. The sizes are a design's own, 1336 by 712, laid over the
// room there is: across and up from its middle.
import { FLAT, focalOf, type Place } from "./view";

export type Size = { width: number; height: number };

/** Where each thing stands, by its key; what is missing from a view is out of sight. */
export type Places = Map<string, Place>;

const DESIGN: Size = { width: 1336, height: 712 };
/** The room the field at the foot takes, in pixels. */
const FOOT = 92;
/** The sizes of what is drawn for the scene, in pixels of the page (parts.tsx). */
export const CARD: Size = { width: 280, height: 112 };
export const STATION: Size = { width: 160, height: 112 };

/** What you turn round stands this deep, so it stays where it is (view.ts). */
const MIDDLE = 1.35;

/** One of the design's pixels on this desk. */
export const unitOf = (desk: Size) => Math.min(desk.width / DESIGN.width, (desk.height - FOOT) / DESIGN.height);

/** How large words and icons are: they grow with the screen, less than the room between them does. */
const LARGEST_WORDS = 1.7;
const SMALLEST_WORDS = 0.8;
const wordsOf = (desk: Size) => Math.max(SMALLEST_WORDS, Math.min(LARGEST_WORDS, unitOf(desk)));

/** A place in the design, turned a little toward the middle. */
function at(desk: Size, x: number, up: number, depth: number, scale: number): Place {
  const unit = unitOf(desk);
  return { x: x * unit, y: -up * unit - FOOT / 2, depth, scale, yaw: (-x * unit) / focalOf(desk.height) / 2.4, shown: 1 };
}

/** A thing that faces you wherever it stands: words. */
const facing = (place: Place): Place => ({ ...place, yaw: 0 });

/** Where a thing goes when it leaves the view: a little farther, fading. */
export const away = (place: Place): Place => ({ ...place, depth: place.depth * 1.3, scale: place.scale * 0.85, shown: 0 });

export const AGENT = "agent";
export const AGENT_NAME = "agent-name";
export const deskKey = (n: number) => `desk-${n}`;
export const nameKey = (key: string) => `name-${key}`;
export const stationKey = (name: string) => `station-${name}`;
export const cardKey = (id: string) => `card-${id}`;

const agentAt = (desk: Size) => facing(at(desk, 0, 38, MIDDLE, wordsOf(desk)));

/** The services in an arc over the agent, evenly, no farther apart than this. */
const WIDEST_STEP = 0.62;
function arc(desk: Size, stations: string[]): Places {
  const step = Math.min(Math.PI / Math.max(1, stations.length - 1), WIDEST_STEP);
  return new Map(
    stations.map((name, n) => {
      const angle = Math.PI / 2 - (n - (stations.length - 1) / 2) * step;
      return [stationKey(name), at(desk, 592 * Math.cos(angle), -10 + 290 * Math.sin(angle), MIDDLE + 0.5 * Math.sin(angle), wordsOf(desk))];
    }),
  );
}

const DESKS = { row: 1220, gap: 56, widest: 262, alone: 300, tallest: 160, up: -152, depth: 1.12 };

/** A row of things before you, each with its name under it; `sizes` are the things' own. */
function row(desk: Size, things: { key: string; size: Size }[]): Places {
  const widest = things.length === 1 ? DESKS.alone : DESKS.widest;
  const width = Math.min(widest, (DESKS.row - (things.length - 1) * DESKS.gap) / things.length);
  const unit = unitOf(desk);
  const words = wordsOf(desk);
  const places: Places = new Map();
  things.forEach(({ key, size }, n) => {
    const x = (n - (things.length - 1) / 2) * (width + DESKS.gap);
    const place = at(desk, x, DESKS.up, DESKS.depth, unit * Math.min(width / size.width, DESKS.tallest / size.height));
    const foot = place.y + (size.height * place.scale) / 2;
    places.set(key, place);
    places.set(nameKey(key), { ...facing(place), y: foot + 28 * words, scale: words });
  });
  return places;
}

/** The agent, what it works with over it, and your desktops before it. */
export function universe(desk: Size, stations: string[], desks: { key: string; size: Size }[]): Places {
  const agent = agentAt(desk);
  return new Map([[AGENT, agent], [AGENT_NAME, { ...agent, y: agent.y + 62 * agent.scale }], ...arc(desk, stations), ...row(desk, desks)]);
}

/** The days, from the farthest: where each stands across the design, how large and how deep. */
const DAYS = [
  { x: -488, scale: 0.56, depth: 1.9 },
  { x: -92, scale: 0.7, depth: 1.5 },
  { x: 390, scale: 0.88, depth: 1.14 },
];
const DAY = { columns: 2, gap: 24, up: -14 };

/** A name that starts at a left edge: its own middle is half its width further. */
const NAME_WIDTH = 256;
const startingAt = (place: Place): Place => ({ ...place, x: place.x + (NAME_WIDTH * place.scale) / 2, yaw: 0 });

/** A day's cards in two columns, its name over their left edge. */
function day(desk: Size, { x, scale, depth }: (typeof DAYS)[number], name: string, cards: string[]): Places {
  const wide = (CARD.width + DAY.gap) * scale;
  const high = (CARD.height + DAY.gap) * scale;
  const rows = Math.max(1, Math.ceil(cards.length / DAY.columns));
  const top = DAY.up + ((rows - 1) * high) / 2;
  const unit = unitOf(desk);
  const places: Places = new Map([[nameKey(name), startingAt(at(desk, x - wide / 2 - (CARD.width * scale) / 2, top + high / 2 + 34, depth, wordsOf(desk)))]]);
  cards.forEach((card, n) => {
    places.set(cardKey(card), at(desk, x + ((n % DAY.columns) - 0.5) * wide, top - Math.floor(n / DAY.columns) * high, depth, scale * unit));
  });
  return places;
}

/** Your chats by day, the newest nearest: `days` from the oldest. */
export function timeline(desk: Size, days: { name: string; cards: string[] }[]): Places {
  return new Map(days.flatMap(({ name, cards }, n) => [...day(desk, DAYS[n]!, name, cards)]));
}

/** A service gone into: each chat that used it, and beside it what it used. */
export const usedKey = (chat: string) => `used-${chat}`;
export function service(desk: Size, name: string, chats: string[]): Places {
  const step = 134;
  const top = ((chats.length - 1) * step) / 2 - 10;
  const unit = Math.max(0.8, unitOf(desk));
  const places: Places = new Map([[nameKey(name), startingAt(at(desk, -212 - CARD.width / 2, top + 112, 1.1, wordsOf(desk)))]]);
  chats.forEach((chat, n) => {
    places.set(cardKey(chat), at(desk, -212, top - n * step, 1.1, unit));
    places.set(usedKey(chat), at(desk, 212, top - n * step, 1.1, unit));
  });
  return places;
}

/** What was looked for, side by side close to you. */
export const FOUND_MOST = 6;
export function found(desk: Size, cards: string[]): Places {
  const columns = Math.min(3, cards.length);
  const rows = Math.ceil(cards.length / 3);
  const step = { x: CARD.width + 24, y: CARD.height + 24 };
  return new Map(
    cards.map((card, n) => {
      const x = ((n % 3) - (columns - 1) / 2) * step.x;
      const y = ((rows - 1) / 2 - Math.floor(n / 3)) * step.y;
      return [cardKey(card), facing(at(desk, x, y, 1, Math.max(0.9, unitOf(desk))))];
    }),
  );
}

/** The desktop itself: the workspace in view as it lies on the page, and nothing else. */
export const desktop = (space: number): Places => new Map([[deskKey(space), FLAT]]);
