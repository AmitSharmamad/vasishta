// The UI catalog: what the agent may draw with render, as json-render
// component contracts. The kit is the shadcn package's own definitions, the
// presentation-only ones: layout, navigation that holds its own state, the
// content pieces, a progress bar, a link; no inputs, no dialogs, nothing that
// writes. Beside them the chat's own rows: json-render's two charts, the
// embedded players, maps and Google files, and this chat's files by path.
// One file is the source of two views — the registry beside it draws each
// entry, and `bun run catalog:export` writes the same entries as JSON Schema
// into the agent's package, where the components tool reads them back for
// the model. Presentation only: no actions, no inputs, nothing that writes to
// the world.
import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { shadcnComponentDefinitions as shadcn } from "@json-render/shadcn/catalog";
import { z } from "zod";

/** A file of this chat, by the path a result named it. */
const file = z.object({
  path: z.string().startsWith("/files/"),
  name: z.string().optional(),
});

/** A playable file: where to start, and whether to start on its own. */
const media = file.extend({
  at: z.number().min(0).optional(),
  playing: z.boolean().optional(),
});

const FILE = "a file of this chat by its path (/files/<name>), as a result named it; `name` is the label.";

export const catalog = defineCatalog(schema, {
  components: {
    // --- the kit: shadcn's own definitions, presentation only ---------------
    Card: shadcn.Card,
    Stack: shadcn.Stack,
    Grid: shadcn.Grid,
    Separator: shadcn.Separator,
    Tabs: shadcn.Tabs,
    Accordion: shadcn.Accordion,
    Collapsible: shadcn.Collapsible,
    Tooltip: shadcn.Tooltip,
    Popover: shadcn.Popover,
    Heading: shadcn.Heading,
    Text: shadcn.Text,
    Avatar: shadcn.Avatar,
    Badge: shadcn.Badge,
    Alert: shadcn.Alert,
    Carousel: shadcn.Carousel,
    Table: shadcn.Table,
    Progress: shadcn.Progress,
    Link: shadcn.Link,
    // --- json-render's own two charts (their demo catalog, vendored in graphs.tsx) --
    BarGraph: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(z.object({ label: z.string(), value: z.number() })),
      }),
      description: "Vertical bar chart: one series as [{label, value}], a value above each bar.",
    },
    LineGraph: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(z.object({ label: z.string(), value: z.number() })),
      }),
      description: "Line chart with points: one series as [{label, value}], in order along the x axis.",
    },
    // --- embedded players and maps (embeds/, one file per provider): the
    // provider's own frame, built from a fixed template — a link or a query is
    // never the frame's source.
    YouTube: {
      props: z.object({
        url: z.string(),
        title: z.string().optional(),
        start: z.number().int().min(0).optional(),
      }),
      description:
        "Plays a YouTube video, music or song from its link (youtube.com/watch, youtu.be, shorts, embed); `start` in seconds.",
    },
    Vimeo: {
      props: z.object({ url: z.string(), title: z.string().optional() }),
      description: "Plays a Vimeo video from its vimeo.com link.",
    },
    Spotify: {
      props: z.object({ url: z.string(), title: z.string().optional() }),
      description:
        "Plays Spotify music: a song or track, album, playlist, episode or show from its open.spotify.com link or spotify: URI.",
    },
    GoogleMap: {
      props: z.object({
        query: z.string().optional(),
        origin: z.string().optional(),
        destination: z.string().optional(),
        travel: z.enum(["driving", "walking", "bicycling", "transit"]).optional(),
        center: z.object({ lat: z.number(), lng: z.number() }).optional(),
        zoom: z.number().int().min(1).max(21).optional(),
        satellite: z.boolean().optional(),
        title: z.string().optional(),
      }),
      description:
        "A Google map. `query` searches and pins places (\"ramen near Shibuya\", an address, a landmark); `origin` + `destination` draw a route (`travel`: driving, walking, bicycling, transit); `center` alone shows a point. `zoom` 1–21, `satellite` for imagery.",
    },
    GoogleCalendar: {
      props: z.object({
        calendars: z.array(z.string()).min(1),
        view: z.enum(["week", "month", "agenda"]).optional(),
        timezone: z.string().optional(),
        title: z.string().optional(),
      }),
      description:
        "Google Calendar: one or more calendars by id (team@example.com, …@group.calendar.google.com) or calendar link, overlaid; `view` week (default), month or agenda; `timezone` an IANA name. Shows only calendars public or shared with the viewer.",
    },
    GoogleDoc: {
      props: z.object({ url: z.string(), title: z.string().optional() }),
      description:
        "A Google Doc, read-only, from its docs.google.com/document link (or published link). Shows only what the viewer may open.",
    },
    GoogleSheet: {
      props: z.object({ url: z.string(), title: z.string().optional() }),
      description:
        "A Google Sheet, read-only, from its docs.google.com/spreadsheets link (or published link), on the tab the link's gid names. Shows only what the viewer may open.",
    },
    GoogleSlides: {
      props: z.object({ url: z.string(), title: z.string().optional() }),
      description:
        "A Google Slides deck in Google's slide player, from its docs.google.com/presentation link (or published link). Shows only what the viewer may open.",
    },
    GoogleDrive: {
      props: z.object({ url: z.string(), title: z.string().optional() }),
      description:
        "A Google Drive file (PDF, image, video, office file) in Drive's previewer, or a folder as its file list, from its drive.google.com link. Shows only what the viewer may open.",
    },
    // --- this chat's own files (files.tsx), one component per type: a card in
    // the drawing, the file opened in the side viewer with the view built for it.
    Pdf: {
      props: file,
      description: `A PDF, opened in the side viewer (pages, thumbnails, zoom, search, text selection) — ${FILE}`,
    },
    Spreadsheet: {
      props: file,
      description: `A spreadsheet or table of any size (xlsx, xls, ods, csv, tsv), opened read-only in the side viewer as the workbook itself (cell styles, merges, number formats, formulas, every sheet as a tab) — ${FILE}`,
    },
    Image: {
      props: file,
      description: `An image, opened in the side viewer with zoom and pan — ${FILE}`,
    },
    TextFile: {
      props: file,
      description: `A text file, opened in the side viewer (markdown formatted with its source a tab away; code, JSON, logs and other text in a read-only editor with highlighting) — ${FILE}`,
    },
    Html: {
      props: file,
      description: `An HTML page you wrote (a .html file with its own CSS and scripts inline or from a CDN), opened live in the side viewer as a canvas — an app, a game, a visual, an interactive explainer. It runs sandboxed: no cookies, no storage, no access to this app — ${FILE} Edit the page by writing a new file and drawing it again.`,
    },
    Excalidraw: {
      props: file,
      description: `A diagram, flowchart, sketch or architecture drawing on an Excalidraw canvas (a .excalidraw file: Excalidraw's own JSON scene, with "type": "excalidraw", "version": 2, "elements" and "appState"), opened on Excalidraw's canvas in the side viewer, where the user can draw on it — ${FILE} Edit the drawing by writing a new file and drawing it again.`,
    },
    Audio: {
      props: media,
      description: `An audio file, opened in the side viewer's player; \`at\` is the second to start from and \`playing\` starts it — ${FILE} The user owns pause and seek from there.`,
    },
    Video: {
      props: media,
      description: `A video file, opened in the side viewer's player; \`at\` is the second to start from and \`playing\` starts it — ${FILE} The user owns pause and seek from there.`,
    },
  },
  actions: {},
});

export type Catalog = typeof catalog;
