# Vasishta design guidelines

How the Vasishta interface looks, reads and behaves. Read this before building or changing any screen in `frontend/`.

The code holds the values: tokens in `src/app/globals.css`, motion in `src/app/motion.css`, desktop themes in `src/themes/`, icons in `src/lib/icons.tsx`. This file says how to use them and why.

**Contents**
1. Principles
2. UX laws we design by
3. Brand
4. Colour
5. Typography
6. Spacing and layout
7. Shape and elevation
8. Icons
9. Components
10. Patterns
11. The desktop
12. Motion
13. Writing
14. Accessibility
15. Engineering rules that protect the look
16. Before you ship a screen

---

## 1. Principles

These come first. When two rules conflict, the principle wins.

1. **Calm, not busy.** Few elements per screen, generous space. If a screen feels heavy, remove something before restyling it.
2. **The agent's work is the content; the interface is the frame.** Chrome stays quiet, neutral and out of the way.
3. **Colour carries meaning, never decoration.** Ink for actions, saffron for what waits on you, state colours for exceptions. Everything else is neutral.
4. **One way to do each thing.** Reuse a component before inventing one. Two things that do the same job look and behave the same.
5. **One primary action per view.** Everything else is secondary, ghost or in a menu.
6. **Everything that looks clickable does something.** No dead links, no fake previews, no buttons that only toast "coming soon" without saying so.
7. **Show the next step, not the void.** Empty, loading and error states each say what is happening and what to do.
8. **Real content, real behaviour.** Design with believable data. Never show a placeholder as a name or "0" as an answer.
9. **The address is the state.** Filters, tabs, sort, view and the open record live in the URL (or the window's address), so Back works and every view can be shared.
10. **Accessible by default.** WCAG 2.2 AA on every background and theme. Not a pass at the end.

## 2. UX laws we design by

Each law, what it means here, and how to apply it.

| Law | What it says | How we apply it |
|---|---|---|
| **Jakob's law** | People expect your product to work like the ones they already know. | Follow known models: the desktop works like macOS and GNOME, the Store like the App Store and Google Play, Search like Google results, Notepad like Apple Notes. Don't invent a new pattern where a familiar one exists. |
| **Hick's law** | More choices, slower decisions. | Short menus, one primary action, progressive disclosure. Discover shows a few shelves; "See all" holds the rest. |
| **Miller's law** | People hold about 7 ± 2 items in mind. | Group long lists (places, categories, tabs). A sidebar rarely needs more than 6 places. |
| **Fitts's law** | Big, close targets are faster to hit. | Primary actions sit where the eye already is (card foot, header right). Targets are at least 24px, 32px for main controls. Whole cards are clickable. |
| **Tesler's law** | Some complexity can't be removed, only moved. | The system carries it, not the person: sensible defaults, smart naming (titles from the first line), automatic saving and syncing. |
| **Law of Prägnanz** | People read the simplest form. | Plain shapes, one card recipe, aligned edges, no ornaments. |
| **Law of proximity** | Things close together read as a group. | Related items sit 4 to 8px apart; groups are 24 to 40px apart. Space separates before lines do. |
| **Law of common region** | Things inside a shared boundary read as a group. | A card holds one thing. Never a card inside a card. |
| **Law of similarity** | Things that look alike read as alike. | Same job, same look: every app card, every list row, every empty state is the same component. |
| **Von Restorff effect** | The one different thing stands out. | Keep exactly one thing different per view: the primary button, or saffron for what waits on you. If everything is highlighted, nothing is. |
| **Serial position effect** | The first and last items are remembered best. | Put the most important place first in a sidebar, the main action last in a row (right side), New first in a menu. |
| **Doherty threshold** | Responses under 400ms keep people in flow. | Optimistic UI, skeletons on load, `<Working>` for anything over that. Never a blank pane while waiting. |
| **Goal-gradient effect** | People speed up as they near a goal. | Multi-step flows show the current step and one next action, never the whole map. |
| **Peak-end rule** | People judge an experience by its peak and its end. | Make completions clear and calm: "Installed. Open GitHub." Not just a disappearing spinner. |
| **Aesthetic-usability effect** | Polished interfaces feel easier to use. | Finish matters: alignment, consistent padding and real copy are part of usability, not decoration. |
| **Postel's law** | Be liberal in what you accept, strict in what you send. | Inputs accept paste, drag and drop, links or words (the search box takes both). Output is always formatted the same way. |
| **Zeigarnik effect** | Unfinished tasks stay on people's minds. | Show what waits on the person (the saffron "Waiting for you" pill) until it is done, then let it go. |
| **Progressive disclosure** | Show what most people need; reveal the rest on demand. | Details in a record's page, rare actions in a right-click or overflow menu, advanced settings behind a section. |

**Nielsen's heuristics** we check every screen against: visibility of system status, match with the real world, user control and freedom (Back and undo always work), consistency and standards, error prevention, recognition over recall, flexibility (shortcuts for experts), minimal design, clear error recovery, and help where needed.

## 3. Brand

> **The house style is Vasishta**, the default (Halo, Slate, Parchment, Retro, Notebook, Zen, Arch and the Jarvis palette were removed on 2026-12-10, and a browser that saved one wears Vasishta). Since 2026-12-23 Earth stands beside it, picked in Settings › Appearance. The rules of each are in section 11.

Vasishta is a calm workspace where an agent works beside you.

- **Personality:** focused, precise, unhurried. Never playful chrome, never "AI magic" styling (no sparkles, no gradient text or buttons, no glow on controls).
- **Name:** always "Vasishta". The mark is the rings wallpaper drawn small: rings whose centres step toward the bottom-right corner (2026-12-13). In colour (flat discs in the wallpaper's own colours on an ink tile, clipped by it) it is the bar's button, the browser tab, the home screen and the desktop app: `app/icon.svg`, `desktop/assets/icon.svg`. As a line (`Icons.Rings`, two rings and the core) it is in menus, About, sign-in and the agent's badge; the desktop app's loading screen draws the same line. No saffron in the mark.
- **One accent, saffron.** It means one thing: *something waits on you* (a question, an approval, a connection to finish). Never a button fill, a decoration or a hover.
- **The main action is ink:** white on dark, near-black on light. Under the Vasishta look it is the colour of the app it stands in (section 11).
- **Light lives on the ground only.** The rings or the photograph behind the desktop are the only picture; surfaces, cards, buttons and text never glow or carry a gradient. Elevation is a 1px top light (dark) or a soft drop (light).

## 4. Colour

Eleven pigments are the only colours of the interface. One family sits outside them: the **app colours** of the Vasishta look, on each app's icon and inside its window (section 11). Components use the semantic tokens, never a pigment by name for meaning.

| Token | Dark | Light | Use |
|---|---|---|---|
| `background` (window paper) | #151a22 | #ffffff | Page and window ground |
| `card` | #1c222c | #f0f3f7 | Content you read or act on, fields |
| `popover` | #1c222c | #ffffff | Menus, dialogs (ink #151a22 on the desktop) |
| `secondary` | #232a35 | #e8ecf2 | Icon tiles, segmented tracks, quiet buttons |
| `inset` | #11151c | #f0f3f7 | Below the page: rails, media wells, unfocused title bars |
| `foreground` (ink) | #e9edf4 | #131923 | Primary text |
| `muted-foreground` (dim) | #aab4c4 | #485364 | Secondary text, meta |
| `faint` | #8994a6 | #566173 | Hints, placeholders (still 4.5:1) |
| `accent` (saffron) | #f6b94a | #9a5d00 | Only what waits on you |
| `border` | #262d38 | #dde2ea | Hairlines, card rings |
| `input` | #666e7b | #858a91 | A field's edge, a switch's off track (3:1) |
| `wash` | white 7% | ink 6% | Hover and selected fill |

These are the Vasishta theme's values (2026-12-12, `src/themes/vasishta/theme.css`): cool graphite, every pair measured at WCAG AA. The system blue (#4fa3f5) is the main action and focus on ink surfaces (bar, menus, dialogs) and the action of the grey system tools.

**States** (use the state name, never the pigment):

| State | Token | Means |
|---|---|---|
| Success | `success` | Healthy, live, done, connected |
| Warning | `warning` | Someone needs to act |
| Danger | `danger` | Failed, refused, error |
| Paused | `paused` | Parked, waiting on a person |
| Info | `info` | In flight, a note |

- Status only for exceptions. A normal row shows no state.
- Show a state with `<State>` (`components/app/state.tsx`): colour plus icon plus word. Colour is never the only signal.
- Pigments by name only for categories, such as code highlighting.

## 5. Typography

- **Faces:** the system's own. Sans (`--font-stack`) for the interface; mono for code, API calls, paths, versions and IDs. Nothing is loaded from the web.
- **Scale:** Major Second (×1.125) off 16px. Only these steps; never a bracketed px size.

| Class | Size | Use |
|---|---|---|
| `text-xs` | 12.64 | Captions, counts, timestamps, result counts only |
| `text-ui` | 14.22 | Interface text: rows, meta, buttons, descriptions |
| `text-read` / `text-base` | 16 | Reading surfaces, a sub-section heading |
| `text-lg` | 18 | Section titles, search result titles |
| `text-2xl` | 22.78 | A page, record or featured title (600, tight) |
| `text-3xl` | 25.63 | The one hero title a front page wears |

**Heading roles.** Every heading uses one role class (in `globals.css`), never its own size, weight and colour. A heading takes its role by what it does on the screen; the tag (`h1` to `h4`) follows the page outline for screen readers.

| Role | Class | Size / weight | Use |
|---|---|---|---|
| Display | `type-display` | 25.63 / 700, tight | The hero of a front page (Search's front page, About) |
| H1 | `type-h1` | 22.78 / 600, tight | The one title of a page, an app view or a record (a Store listing, a new chat's greeting) |
| H2 | `type-h2` | 18 / 600 | A section: Store shelves, a library section, a settings section, a dialog or panel title |
| H3 | `type-h3` | 16 / 600 | A block inside a section: "About", "What it installs", a table's title, a tool page's part |
| H4 | `type-h4` | 14.22 / 500 | A group or a card's name: shortcut groups, a timeline item's title |
| Label | `label-sm` | 12.64 / 500, dim | Section labels in menus, sidebars and dense panels ("Today", "Timers", "Attempts") |

- Only one H1 per view. Never skip from H1 to H3 inside one view.
- Markdown in chat answers steps down one role (its `#` is an H2, `##` an H3, `###` an H4), so an answer never outshouts the screen around it.
- Search result titles are the one exception: `text-lg` regular, as results pages draw them.

**Text rules**
- Body text never below 14px; 12.64 only for captions, counts, timestamps and labels.
- Weights: 400 body, 500 labels, names and buttons, 600 for headings H3 and up.
- Sentence case everywhere. No ALL CAPS, no tracked eyebrows.
- Centred text only in compact, symmetric blocks (app cards, empty states, front pages). Everything else is left aligned.
- Use `text-balance` on short centred lines so they don't break with a single orphan word.
- Digits are tabular everywhere.

## 6. Spacing and layout

**The grid is 8px.** Every padding, margin and gap is a multiple of 8. Use 4px multiples (4, 12) only where 8 doesn't fit: tight pairs like an icon and its label, a name and its meta line, a compact control's inner padding.

- **Allowed steps:** `0`, `1` (4), `2` (8), `3` (12), `4` (16), `6` (24), `8` (32), `10` (40), `12` (48), `16` (64).
- **Never:** half steps (`0.5`, `1.5`, `2.5`, `3.5`, which are 2, 6, 10 and 14px) or bracketed px values for spacing. The same goes for hand-written CSS: `0.5rem`, `1rem`, never `0.625rem` or `10px`.
- On 2026-11-02 every spacing value in `src/` was snapped to the grid (2→4, 6→8, 10→8, 14→12). Keep it that way.
- Sizes of things (icons `size-3.5`, controls `h-7`) are not spacing and follow their own steps.

| Token | px | Use |
|---|---|---|
| `gap-1` | 4 | Name to meta line, icon to text in a chip |
| `gap-2` | 8 | Buttons in a row, items in a toolbar |
| `gap-3` / `gap-4` | 12 / 16 | Inside a card, between cards in a grid |
| `p-4` | 16 | Card padding; window content on phones |
| `p-6` | 24 | Window and page content on desktop; featured card padding |
| `gap-6` | 24 | Between a section heading and a busy block; between search results (`gap-8` 32) |
| `gap-10` | 40 | Between page sections |

**Fixed heights**
- Window and record bars: `h-12` (48px).
- Controls: `h-8` default, `h-7` small, `h-11` for a large search field. Buttons match the input next to them.
- Sidebar rows: `h-8`.

**Window content**
- Content padding is `p-6` on desktop and `p-4` below `md`. Content never touches the window edge.
- Reading columns cap at `max-w-2xl` (search results, articles) or `max-w-3xl` (a record's page). Lists and grids use the full width.
- A horizontal scroller bleeds to the edge with matching negative margin and padding (`-mx-6 px-6`), so cards line up with the content above and scroll under the edge.

**Grids**
- Card grids are fluid: `grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4`. Cards take their column's width and the row's height.
- Never fix a card's aspect ratio and a minimum size together in a fluid grid. The card grows wider than its column and overlaps its neighbour.
- In a row of cards, push the action to the foot (`flex-1` on the text block) so every button lines up.

**Responsive**
- Design for 375px first: no horizontal page scroll, sidebars hide below `md` and their places move to a top row.
- Side-by-side headers stack below `md` (`max-md:flex-col`).

## 7. Shape and elevation

- **Radius** (from `--radius` 6px under Vasishta): `sm` 2, `md` 4 (controls, chips), `lg` 6 (cards, menus, panels, dialogs), `xl` 10 (app cards, featured cards), `full` (pills, dots, avatars); windows 8. App icon tiles: `rounded-xl` (48px), `rounded-2xl` (64px), `rounded-[1.25rem]` (80px).
- **Nested corners:** outer radius = inner radius + padding. An element holding a pill is a pill.
- **Elevation:** `shadow-card` for cards, `shadow-raised` for menus, app icon tiles and anything floating, `shadow-bar` under a sticky bar.
- **Lines:** prefer space. When a line is needed, use an inset hairline (`shadow-[inset_0_-1px_0_0_var(--border)]`), not a border box. No coloured left borders.

**Card recipes** (pick one, never mix)

| Card | Recipe | For |
|---|---|---|
| List card | `rounded-lg bg-card shadow-card ring-1 ring-border` + `RecordList` rows | Records you scan and open |
| App card | `rounded-xl bg-card px-4 pt-6 pb-4 text-center shadow-card ring-1 ring-border`, hover `ring-input`, 64px icon tile, name, two-line description, pill action at the foot | Store listings |
| Media tile | 4:3 well in `bg-inset`, `rounded-lg ring-1 ring-border`, name and meta under it | Images, videos, files |
| Featured card | `rounded-xl bg-card p-6`, 80px icon, title `text-2xl`, line, primary action | One lead item per page |
| Facts strip | One `rounded-lg` card split by inset hairlines, label over value, centred | Version, size, category |

Never a card inside a card. Never a gradient, glow or coloured border on a card.

## 8. Icons

- One set: Lucide, through the register in `src/lib/icons.tsx`. Importing an icon set elsewhere is blocked by lint.
- One meaning, one glyph, one drawing at every size: the glyph in a menu row and the app's tile are the same drawing. Add a new meaning to the register first, with a comment.
- Lucide's grid for every glyph: 24 units, stroke 1.75, round ends and joins, no fill. Our own drawings (`components/glyphs.tsx`) keep the same grid. 16px in controls; 24 to 40px on app tiles.
- A family shares a base, and its verb is a mark in the bottom-right corner, cut out of the base (`marked` in `glyphs.tsx`): a package with plus, refresh or minus is install, update and uninstall; a bookmark with plus, search, pencil or x is remember, recall, revise and forget; an alarm clock with plus, list or x is schedule, scheduled and unschedule; a chat with plus, arrow or stop is new, tell and stop.
- Service brands use `<Mark slug>` from `src/lib/marks.tsx`, or `brandIcon(slug)` where an app needs its brand as a glyph. No brand is redrawn.
- An installed package's glyph is named in `PACKAGES` (`components/os/apps.ts`), by its manifest's name.
- No emoji as icons. No decorative icons or dots before titles. No icon on the primary button.
- App icons are flat: the app's glyph in paper on the app's colour (section 11). Never a gradient, bevel, inner highlight or 3D look, which reads old-school.
- A toolbar's controls are icons: Filter (it opens to a field when used), Sort, Grid, List, Add, Download, Mark all read and Stop. Each keeps its word as its `aria-label` and `title`. A line told only on hover shows on the page where there is no hover (`[@media(hover:none)]`).
- A file shows what is in it (`FilePicture`, `components/os/apps/file-picture.tsx`): a photo, a video's frame, a first page or a text's first lines, with its app's small tile in the corner. One that cannot be drawn shows its page icon.
- What a thing belongs to is its icon: a chat step wears the logo of the service it calls, a notification the icon of the app it came from (`SourceIcon`), an install row its package's logo.
- One action, one glyph, one word on every screen: Back is `ArrowLeft`, New chat is `NewChat`, Reload is `Retry`, the bin (`Delete`) only deletes a file or a record, and Uninstall and Forget wear their own glyphs. A control that opens a confirm ends in "…". The rules in full are the `icons` skill (`.claude/skills/icons/SKILL.md`).

Key app glyphs: Chats `MessageSquare`, Memories `BrainCircuit`, Timeline `Route`, Notepad `NotebookPen`, Gallery `Images`, Charts `ChartColumn`, Videos `Film`, Music `Music`, Store `ShoppingBag`, Library `FolderOpen`, Manual `BookOpenText`, Settings `Gear`. The Store reads the same glyphs. Window controls: Maximise is a square, Restore two stacked squares. An installed package shows its manifest name with each word capitalised (`packageLabel`, `apps.ts`); GitHub, Slack and Google Calendar wear their brand mark.

## 9. Components

Reuse before inventing.

- **Primitives** (`src/components/ui`, shadcn): `Button`, `Input`, `Textarea`, `DropdownMenu`, `Popover`, `Dialog`, `Tooltip`… Raw `<button>`, `<input>`, `<textarea>` are banned outside it by lint; restyle with `className`.
- **Building blocks** (`src/components/app`): `RecordList` / `RecordRow`, `EmptyState`, `ErrorState`, `State`, `Menu` (right-click and overflow), `Page` / `PageHeader`, `ListFooter`, `SearchField` (every filter and search, 32px, or the 44px pill), and the segmented look `SEGMENTED` / `segment(on)` (`segmented.ts`) that every switch between named views wears. EmptyState and ErrorState are centred, a tile above the words; a window shows list-shaped skeleton rows while its page loads.
- **Missing component?** Take it from shadcn and add it to `src/components/ui`. Don't hand-roll.

**Buttons**

| Variant | Use |
|---|---|
| `default` (ink) | The one primary action in a view. No icon. |
| `secondary` | A card's own step (Get, Open, Update), as a pill: `rounded-full px-4`. |
| `outline` | A secondary action beside content (Connect, Try again). |
| `ghost` | Toolbars and bars, usually `text-muted-foreground`. Back buttons. |
| `destructive` | Only inside a confirmation. |

**Inputs**
- Labels always on top of the field, never beside or inside it.
- A filter is `Input h-8` with the search glyph inside on the left. A main search field is `h-11 rounded-full`.

**On and off settings: always a switch.** Every yes-or-no setting is a row: the label and what it does on the left, a `Switch` on the right (`SwitchRow` in `theme-prefs.tsx`). Never a two-word segmented control for on and off, so "on" is always the same place and the same gesture. A segmented control is for choosing between named options (Dark, Light, System; Subtle, Balanced, Vivid).

**Reset with Undo, not a confirm.** A harmless reset (Appearance › Reset to defaults) acts at once and offers Undo in its toast; a confirmation dialog is only for what can't be undone.

**Settings pages: one section per subject.** Short sections with an H2 and one line of what they govern, in the order people look for them (Appearance: Theme, Mode, Background, Pointer, Sound, Motion, Reset).

**Tabs and switches**
- Tabs over results (like Google): text links with a 2px ink underline on the active one, counts muted beside the label.
- Segmented control for view switches: a `bg-secondary p-0.5 rounded-md` track, the active segment `bg-background shadow-card`. One per toolbar, never two side by side.

**States every screen needs**
- **Empty:** what goes here and how to fill it. Show the action, never "0".
- **Loading:** a skeleton shaped like the content, or `<Working>` with a word.
- **Error:** what happened and what to do, with Try again.
- **Partial and long:** long names truncate with a title tooltip; long lists page or virtualise.

## 10. Patterns

**Window anatomy:** sidebar of places (optional) → toolbar (filter, count, place views, sort, Grid/List, in that order) → content. Selectors always come before actions.

**When the agent waits on you** (2026-12-11): every pause is asked where you are looking, in one place.
- **In the desktop's dialog** only when the call changes every chat: installing, updating or uninstalling a service or package, and switching web search. The server says which, with `reaches` on the tool's traits (`agent/tools/traits.py`), sent on each `ask` event; the frontend never keeps its own list (`isGlobal` in `lib/pauses.ts` only reads it). The chat's card then holds no buttons and says "Waiting for you in the dialog"; the bar's "Waiting for you" brings a hidden dialog back. A new tool that changes every chat sets `reaches` and nothing else.
- **At the desktop's corner** (2026-12-16, `PauseCorner`) as well, for what is asked on a card, while that card is not in view: the same words and the same two buttons, in any workspace. A forked chat's card in the pane is in view when the chat beside it is (`shownIn`, `lib/pauses.ts`). Show goes to the window it would land in, ringed at the point, or to the chat; Hide leaves it to the bar's "Waiting for you".
- **On the chat's card** for everything else: timers, webhooks, clicks and keys on the screen, a call resting on a document that asks first, a sign-in. No dialog opens.
- **Each chat owns its own pause**: a chat clears only its own (`showPause(chat, …)`), so a chat behind never takes away another's dialog; the dialog shows the newest still waiting.
- **Buttons say the action, never Allow / Reject**: the cancel first, the action last, both from `buttonsOf` in `lib/pauses.ts`, the one owner of the words (Don't install / Install, Keep / Uninstall, Keep current / Switch, Don't schedule / Schedule, Keep as is / Reschedule, Keep timer / Unschedule, Don't listen / Listen, Don't open / Open, Don't call / Call for a request (rest, grpc, graphql, elasticsearch), Don't click / Click (Double-click, Right-click, Scroll, Move by the action), Don't type / Type, Don't press / Press keys, Don't run / Run for everything else; a sign-in's Not now / Connect). One that deletes (Uninstall, Unschedule) is `destructive`. Words, not icons: the family glyphs differ only in a corner mark.
- **Several calls held together** take one answer for all (the server takes one yes or no): Don't do any / Do all N, with no say per row.
- **Long words never make it long**: the dialog's question and buttons stay put and only what it holds scrolls; a reason or review shows three lines and Show all (`Folded`, `chat/wait-card.tsx`); a card's sentence keeps to two lines; a list of services or calls sits in its own box of about four rows; the request on a card is capped and scrolls.

**Library** (Gallery, Videos): places for type, filter, Grid/List. Grid shows media tiles; List shows `RecordList`. "Add files" is the one primary action; dropping files on the window does the same.

**Documents** and **Slides** (a Word document, a PowerPoint deck): the pages one under another on the window's ground, white as they print in either mode, with the page you are on, the arrows between pages and the zoom in one small bar at the corner (`documents/pages.tsx`, shared by both). Read-only, drawn by `@silurus/ooxml` in the browser; only `.docx` and `.pptx`.

**Charts** (a chart from data): a JSON file of chart.js's own configuration (`type`, `data`, `options`), drawn by chart.js, labels in the window's dim ink. No extension of its own: a JSON file opens in Text Editor, and Charts is one choice under Open with. Data only: nothing in the file runs. A file that is not a chart, or names a type chart.js does not know, says so.

**Open with** (a file's right-click): every app that opens the file, by what each declares in `apps/registry.ts` (an extension, a type, or a type's family), the desktop's first and then the installed packages', as a submenu after the click's own action. A file card in a chat opens in an installed package when its manifest names the type in `default_for` (a `.mid` in Raga), before the desktop's own app. One owner, `apps/open-with.tsx`: the Library's file menu and a chat's file chips and tiles all use it.

**Record page** (a Store listing, an open file): full-bleed (`bare` frame), a 48px bar with a ghost back button naming where it goes ("Store", "Library"), then the content in a centred `max-w-3xl` column.

**Store:** Discover leads with one featured card, then one scrolling shelf per category with "See all". A category page is a grid of app cards. Every card offers exactly one step. Test, the last place (2026-12-20), lists the test apps: made-up services that bring their own backend, read from their own public catalog (`TEST` in `lib/store.ts`) and downloaded one at a time as each is installed; they stay off Discover and out of Integrations.

**Search results** (the Search app): sticky bar with the pill search field and the tabs under it; a small result count; one column of results 32px apart (site line, mono path, title link); a numbered pager.

**Music** (and audio anywhere): the library down the left (From chats, then In your sandbox; each row its tile, name and source, the one playing showing three moving bars), Add files or a drop on the window; on the right, Now playing: the artwork in Music's colour with a visualiser that follows the sound (Web Audio analyser, resting under reduced motion), the title (H2) and its source, the scrubber with time left, Previous / Play (the ink circle) / Next through the library, and volume. Empty: "Nothing playing" with the one action that fills it. A chat's audio card is the same player in small: the track's tile and name over the controls on one card, Play as the ink circle (Plyr underneath, so the agent's play, pause and seek still drive it).

**The pane beside a chat** (2026-12-22, `chat/beside.tsx`): one at most opens when asked for, on a solid ground: the Tool of Thoughts (its button over the talk, from 1024px of room; the stage's width does not count) or a chat this one forked (its row in the list). Opening one takes the other's place. Nothing opens there by itself, a chat that waits on you included; once you answer the one open there, the next that waits takes its place, and after the last the pane closes. Its 48px bar names what it holds, then Whole width and Close; the same button or row closes it too. **Tool of Thoughts**: the view tabs (Tree, Story, Services), the map behind them to the pane's foot, opened on the whole chat or, when that does not fit at a readable size, its latest turn. A count of what failed, or of weak citations, stands on the tabs' row only when there is one, and lights where they are. A picked item opens over the map with Tree as the way back, or at its right edge where the map is wide; in the Story a picked step takes the list's place in a narrow pane.

**Manual** (every tool the agent has, renamed from Help on 2026-12-09, at `/manual`): the parts down the left as every app keeps its places (Index, then the parts under their sections, Instructions, Kernel, World and Computer use, the one in view lit); the Index is one search, the parts as cards under their sections, then every tool A to Z; a part is its pages as rows; a page is one reading column (68ch) with its part above the title, On this page beside it when wide, and Next in the part below. Its words are the agent's own: `docs/export.py` writes `docs/manual` from the code (each tool's name, description, fields and traits, and each part of the prompt, word for word), and lib/help.ts reads it, so the app never drifts from what the model is told. A link between pages is the file's own (`schedule.md`), so the same pages read on GitHub.

**Benchmark** (the install tool's benchmark): one place down the sidebar, Install (since 2026-12-08; the other tools' places were taken off for now). The front page is two chart cards, Score (a dot a run, a row a model, on one scale from 0 to 100%) and Cost of a run (a bar a model, the average), then the tasks by kind as cards that fill the width (the name, what it is, how many models ran it), two small kinds side by side in a wide window. No score of a model over all its tasks: the models have not run the same ones. A dot's tooltip names its task and score, and a click opens the task; the dots take no focus, as the list holds every task. A task's page (`task` in the address) and a model's page (`model` beside it) use the window's width, up to `max-w-7xl`, and the same boxes in the same places: Install calls, Config and Security scheme side by side, then APIs as a strip of five counts. On the task's page they say what is needed and its marks, under what the agent is told and how a right run goes, with the detail folded and the models that ran it below (a bar and a score a run, a line where the best possible is). On the model's page they say what one run did: a kept rule is its value and a check, a lost one has a cross, its value in `danger` and what was needed under it. Missing, invented and different operations follow in boxes that scroll inside. Several runs are a segmented control (`run` in the address). A long sign-in (OAuth) takes two columns, with the other two boxes stacked beside it; in a narrow window everything stacks. Marks in the charts and bars are `primary`, so each look draws them its own way. Every mark and value is `benchmark/charts.json` at the repo root (lib/benchmark.ts), which `benchmark/charts.py` writes with the grader's own code; the app holds only the words around them.

**System Monitor** (what runs now, 2026-12-10): only what runs this moment, never history. Two numbers (chats running, live listeners), then Processes, the chats the ps tool lists (`GET /ps`, sent again by the server each time a turn begins or ends, while open), each with what it was asked, the chat it was forked from, the model it runs on, its calls still running and its tokens this turn, both live from the chat's own turn stream, and Stop as a word; a row leaves the moment its turn ends; and Listeners, the live webhooks and timers. Past chats are in Chats, services in Applications.

**Notes and reading** (Notepad): list on the left titled by each note's first line, the note on the right, read-only, with Download.

**Browser** (web pages, added 2026-12-09): a tab strip as Chats draws it, then one bar with Back, Forward, Reload (Stop while loading), the address and Open in your browser, then the page. In the desktop app each tab is Electron's `<webview>` (`webviewTag` in `desktop/src/main.js`), kept mounted while it is behind, so the site draws and signs in as in any browser; words that are not an address are searched on DuckDuckGo. A plain browser has no `<webview>` and most sites refuse a frame, so there the window says so and an address opens in a tab of that browser. While the pointer is held outside a page (a window dragged or resized over it), the pages let it pass.

**Chats (tabs, like a browser):**
- **History panel** down the left (`chat-history.tsx`): a filter, then every chat grouped by day (Today, Yesterday, Previous 7 days…), the open one lit, "Show more" at the foot. A click opens the chat in a tab or brings its tab forward; middle click or right-click opens it in a new window. It hides and shows from the strip's first button, remembers the choice, and floats over the chat below `md`. It is the one place for history (no separate Recent menu).
- A 48px tab strip on `bg-inset` under the title bar: the history toggle, the tabs, then New chat (+, "New chat · Ctrl Shift O").
- A tab is `h-8`, 128 to 224px wide, `rounded-md`. The tab in front is `bg-background shadow-card`; the others are muted and wash on hover. Its close shows on the tab in front, and on hover or focus for the rest. A middle click closes it.
- A tab's dot tells what its chat is doing: ink and breathing while it works, saffron when it waits on you. No dot when idle.
- Every open tab stays mounted, so a chat behind keeps running. One new (unnamed) chat per window; New brings it forward.
- A turn runs on the server, apart from the page. Closing the tab or reloading does not end it: the chat opened again reads what was saved and follows the turn from its first event. Only Stop ends a turn. A message sent while a turn runs waits for it: the agent takes it in before its next step, or begins its next turn on it. Until then it sits above the box, muted, marked "Waiting for the next step"; it joins the talk at the point the agent took it in.
- A run the agent did not wait for keeps its row working, timer running, after the turn has ended; its result lands on that same row when it arrives. The turn that result begins starts on its own, and the chat shows it without a reload.
- **The forks are one list, never steps** (2026-12-22, `chat/fork-list.tsx`; they were chips): not rows of the timeline and not in its count. The list stands under the work, open or folded: a line that counts the forks and says in saffron how many wait for you, then the forks. When the agent did nothing but fork, the list stands without a Worked line. A chat opened with forks that wait shows that line in view. Those that wait on you come first and say what they need; those that run come next, then those that ended without an answer, with the word for it; the answered ones are a grid of names, a check each. No times: the call returns at once, so its time is not the chat's. A name is the call's reason without the words all of them share. Nothing is answered in the list: the buttons are on the chat's own card. It folds to its line once every fork has ended, and a fork made alone is its row with no line. A press opens the chat in the pane beside the talk, below 1024px over it; another press, or Close, puts it away. A refused fork made no chat, and a press says why. In the pane the chat has no input bar, since the chat that forked it runs it through tell and stop, and its task is one line that opens on a press; a fork in its list opens in the same pane. A fork still waited on is found in `GET /ps` by its task (`lib/processes.ts`, one stream for the page). A forked chat opened in its own tab also has no input bar while it runs, and says so.
- **The agent draws nothing.** It makes files, and each file a sandbox run made stands in the talk as a card where it was made, whether or not the steps are unfolded: the step that made it ends its Worked line, the card stands under that line, and the work after it goes on in a Worked line of its own, its step numbers carried on (`cutsOf` in `chat/work.tsx`). A card is the icon the Library gives it and its name, nothing more (`FileCards` in `chat/tools/kit.tsx`). Nothing opens by itself: a click opens the file in its app's window, and a file no app opens goes to the chat's own viewer. Open with lists every app that opens it.
- Right-click a tab: Open in new window, Open on desktop, Copy link, Close tab. **Open on desktop** (2026-12-22) puts the chat on the ground in place of the one there, closes its tab and shows the desktop; it is also a word at the tab strip's end for the chat in front (hidden on a phone), and in a history row's menu. Several Chats windows can be open; a chat opened from anywhere goes to the Chats window in front.
- The tabs a browser had open come back on the next visit.
- **Closing the last Chats window only hides it**, like a Mac app: its tabs and running chats survive and come back as they were from the dock. Closing an extra Chats window (or "Close all windows") still closes it.
- **Inside a Chats window the chat has no title bar**: the tab names it, so its header is only its actions (Tool of Thoughts, Stage), a 48px bar, and the talk starts right under it.
- **The chat's bar** (2026-12-14): the chat's views stand in one bar over the talk, as wide as its 768px column: the Tool of Thoughts, then Stage. No title in it; on the desktop it sits 16px down from the screen's top. How full the context is and the model stand in one row over the box, on its right; no clock, since each answer says how long it worked. New chat is the desktop's, not the chat's: it is in the desktop's bar.
- **How full the context is**: a 14px ring and the share beside it (`3%`), over the box beside the model, as editors show it; quiet while there is room, warning past 80%, danger past 90%. Its tooltip says the window (`Context 15k of 512k`), then Input, Output and Cached as label and value rows, "Totals for this chat" under them. Tooltips are the popover colours, never inverted: text on one is `popover-foreground` or `muted-foreground`.
- No stage preview or examples beside a new chat: the empty chat is the greeting, centred, and the box under it; the things to try roll through the empty box. No list of them under it, and no permission mode beside it (2026-12-14): the server decides which calls ask first, by each tool's traits.

## 11. The desktop

The product is a desktop (`/os`). **Chats is the main app**, first in the dock. The desktop starts with no window open (since 2026-12-06), except Chats when the address names a chat or a draft (`/os?chat=`, `/os?draft=`). **A reload brings the desktop back as it was** (2026-12-22, `components/os/saved-desktop.ts`): the windows, where they stand, the workspace and the chat on the ground, kept for that browser tab until it closes or the user logs out. What was typed and not sent is not kept. Chats opens maximised, and everything else opens as a window over it. The desktop's ground holds a chat of its own; clicking it shows the desktop.

- **The desktop holds a chat.** Under every window the ground is a new chat, or one put there by Open on desktop, drawn exactly as a new tab in Chats is: the greeting and the box with + and the model picker. It stays mounted under the windows, so a turn started there keeps running. It works as a chat in a Chats window does: the bar says Working and Waiting for you for it, the stage takes its room beside it, and once it has talked, New chat in the desktop's bar begins another (the one before stays in Chats).
- **"Ask Vasishta" in the spotlight (Ctrl K) sends straight away**, by opening Chats in a new tab. "Ask in a new chat" from a menu only fills the box, because its draft is a starting phrase for you to finish.

- **Top bar:** Vasishta menu, the window in front ("Chats", "Library · Sandbox"), what waits on you; search (Ctrl K), clock, account.
- **Dock:** Chats first, then the primitives (Library, Terminal, pinned services, Settings, Apps). Everything else lives in the app grid and the spotlight.
- **Opening a chat** from anywhere (a link, the spotlight, the Vasishta menu, Ctrl or middle click for a new window) goes through the desktop to the Chats app, never to a page of its own.
- **Windows** open free, except Chats, which opens maximised. Apps opened by address (`/os?open=/help`) open over Chats.
- **A full-screen window fills the desktop edge to edge**: square, no edge, no gap, so the whole space is the work. **A window on half of it keeps an 8px gap and 16px corners**, so two halves still read as two windows over the light.
- **One app per job in the app grid:** Chats is the only way into chats (no separate "Chat" tile).
- **Windows come from their dock tile and go back to it.** Opening, minimising and restoring fly between the window and its app's tile (480ms out, ease-out; 320ms back, ease-in-out; from 12% scale), so a window visibly belongs to its app. Every open app has a tile: the dock's own, or one the dock adds while the app is open (Store, Search, Notepad…), which grows in (200ms) as its window flies out of it, and goes when the last window closes. The flight is decided once the tile exists; an app with no tile rises in place, and reduced motion or a page in the background skips the flight. Minimising holds the window at the tile until it hides (no flash back), and never waits on an animation longer than it lasts.
- **Closing is not minimising.** Flying into the dock means "still there", so a closed window fades and shrinks where it is (160ms, to 96%). If it was its app's last window, the app's temporary dock tile shrinks out with it (200ms, to 40%) instead of blinking away. Chats is the exception: its last window only hides, so closing it flies into its tile like a minimise, which is where it went.
- **An app's own code lives in its folder** under `components/os/apps/` (`gallery/`, `text-editor/`, `music/`, `charts/`…), the games' way: the view or embed it draws a thing with is there, and the chat imports it from there. The apps that show one thing a chat made (Gallery, Videos, Text Editor, Spreadsheet, Documents, Slides, Excalidraw and Charts) share one window, `media-app.tsx`; an app that only shows what a chat made stays out of the app grid (`VIEWERS` in `desktop.tsx`).
- **Adding an app:** an entry in `TILE_APPS` (or `APPS`) in `src/components/os/apps.ts`, a page in `src/app/os/windows.tsx`, a kind in `components/os/apps/desktop-app.tsx`, a frame in `FRAMES` if it has places or a toolbar, and a listing in the Store.
- **The agent's pointer is the desktop's, never an app's** (added 2026-12-07, `src/atty/`): the rishi under it (`public/rishi.svg`, white jata, the ash lines on his brow, a long white beard, cut to a circle with a white edge) and no name, drawn over every window and menu, with a ring where it clicked, and the keys it pressed as keycaps (the row of its last acts at the foot was removed on 2026-12-14: it covered the chat's box once the bar moved to the top). The agent works at its own speed and never waits for it; a mark stays about a second after the act. A password shows as dots. `act.ts` lands an act and shows it, `land.ts` is the one code that clicks and types, on the desktop's page and, through `apps/bridge.ts`, on every package's; a package built before it has to be built and installed again. Another site's page in a window takes no act. Every act names its window and lands there, though another window covers it (2026-12-16): the window is not brought over yours, the pointer is drawn only where you can see it land, and your typing stays where it was.
- **Workspaces** (2026-12-16, `components/os/workspace.tsx`), as an Arch desktop has them: numbers at the bar's left end after the Vasishta menu, the one in view filled, one whose chat runs underlined in the agent's blue, one whose chat waits on you filled in saffron. 1 is the user's, with the chat on its ground. The agent's `open` opens in a workspace of its chat's own, the next number with no window, and nothing the user sees moves. The bar, the switcher and Close all windows are of the workspace in view; an app opened from the bar is the user's window there, else theirs in another, which comes into view, else a new one, never one the agent works in. A link followed in a window opens in that window's workspace. A workspace goes with its last window. One behind stays laid out at its full size, under the one in view, and holds its own menus and dialogs (`lib/layer.ts`): none of them takes a press, a scroll or the focus from the user. The focus stays with its workspace and is back when the user is. A picture of a window behind shows its workspace for as long as it takes.
- **A window the agent opened** (2026-12-16) fills its workspace, edged in the agent's blue while its chat runs and in saffron while that chat waits on you, with its own button in the bar. Its title bar says which, with the one button for it: Stop, which ends the chat's turn, or Give back. A press of yours inside it takes it over: it says "You have it", and nothing of the agent's lands there until you give it back. A window of yours that the agent looks at or works in stays where it is and is lit in its blue, with the agent's mark in its title bar, until a moment after its last act. A window it reads is swept once by a band of its blue; a picture of it is a shutter's flash (`app/motion.css`).
- **Apps the agent does not work** (2026-12-16): the list is `vasishta/src/vasishta/world/apps/hands_off.json`, by each app's registered name; the server alone reads it. The agent opens, sees and scrolls one, and no click or key of its lands there. Adding an app is adding its name; no code names one.
- **A link never sends a message as you** (2026-12-16): it fills the box; only the desktop's own search sends.
- **Naming:** an app is named for what it holds (Notepad, Memories, Timeline). Keep names short and distinct from system features like the global search (Ctrl K).
- **Glass** only for what floats over content: top bar, dock, menus, spotlight. Never on cards.
- **Themes** (`src/themes/`): Vasishta and Earth; the six Linux themes of 2026-12-15 were removed on 2026-12-24, with the tiled windows and the other places for the apps that only they had. One is worn at a time, named on the desktop as `data-look` (`theme.look` in `lib/prefs.ts`); Vasishta is the default. Picking one in Settings › Appearance also puts its own rings behind the desktop. Each is a folder: `theme.css` (its colours in dark and light, and what it alone draws), its two rings, and `theme.ts` (its name, and its scene if it has one). What they share is `base.css`, which holds no colours and reads the values a theme sets. Every rule in a folder is under that theme's own `data-look`, so no theme reaches another.

  | Theme | The apps stand | App icons | Windows | Face |
  |---|---|---|---|---|
  | Vasishta | In the bar on top | Flat, paper on the app's colour | Float | JetBrains Mono |
  | Earth | In the bar on top | As Vasishta's | Float, and hang on the house's wall or in orbit when you step back | JetBrains Mono |

  - **Yellow means only what waits on you** in both themes, and code is in JetBrains Mono.
  - **Adding a theme:** copy a folder, then its line in `index.css` and in `index.ts`. Removing one is the reverse; a browser that saved it wears Vasishta. Measure every pair at AA in both modes.
- **Earth** (2026-12-23, all of it in `src/themes/earth/`): the desktop hangs in orbit. A theme can have a scene of its own (`Scene` in its `theme.ts`, given what `src/themes/scene.ts` says); under every other theme none of it is loaded or on the page.
  - **Four views on one line:** Desktop, House, Universe, Timeline. The universe has the agent as the light in the middle, the services it works with over it and the workspaces before it; a service opens to the chats that used it. The timeline has the chats by day. The bar has the four as icons, on its right, and the foot only the field that finds. `Alt -` and `Alt =`, a pinch or the wheel, one gesture a view; arrows go from thing to thing, Enter goes in, Esc comes home to the desktop (from a service to the universe), typing finds. There is no free flight.
  - **The house** (2026-12-24, `src/themes/earth/house/`): one step out you stand up from your desktop, and it is a screen on the study's wall. Up to three desktops hang there, each the desktop itself, live (`wall.ts`): the one in view, yours, then those that need you. From the seat before a screen it lies exactly as it does on the page, so standing up and sitting down have no cut. A drag looks round, a press on the floor or the arrow keys walk (`feet.ts`), Tab goes from thing to thing.
  - **In the house everything is the user's own.** The shelf has the desktop's apps, and in its lowest row the services used most; the frames have the newest memories; a letter lies on the table, saffron while something waits for you. A place with nothing in it is a plain box or a bare frame. A press goes in.
  - **Vasishta is a small light there, never a figure.** It goes where its call is at work, and the thing there moves by itself: the card cabinet (search, fetch), the telephone (a service, whose box comes forward), the globe (web), the frames (memory), the clock (timers), the bell (webhook), the workbench (python, bash), the keys before its screen (open, see, mouse, keyboard), the shelf (install); `tools.ts` is the one list. Blue at work, saffron waiting for you, red refused, with the reason and the call beside it. While its chat thinks, it is at its place by the desk with what you asked. One light a chat, three at most. Nothing moves without a call but the clock.
  - **The house's light is real.** It was worked out ray by ray and is saved for every surface (`surface.ts`): the sky, what the sun throws back from the east, the south and the west, and the lamps, each apart, so any hour is some of each (`hour.ts`). The sun is the user's own, by the clock and the time zone, and shines live. No glow, no neon. Whoever changes a wall or a sofa has to work the light out again.
  - **It is loaded when it is first stepped into,** about 15 MB, and until then you stay where you are. While you sit at the desktop none of it is drawn.
  - **Only what moves is drawn.** A call goes out as its service's icon on a thread, and comes back or stops there refused (`calls.ts`, read from the chat's own stream). Nothing shown is made up: a thing the server does not know has no place in it.
  - **At the desktop nothing is on a window:** no transform, no opacity, no order. Stepped back, the windows are the desktop's own, drawn where they are on the page (`flight.ts`), never moved in it: an embedded app would load again.
  - **The colours are space's own:** black, white sunlight, the Earth. No neon, no tinted clouds. Blue is the agent at work, saffron what waits on you, red a refusal. The Earth has this hour's real day and night over the user's time zone, in every view and drawn again each minute; the agent's light falls on nothing of it. At night its real cities shine where they are (`sky/cities.ts`).
  - **The view is the user's alone.** The agent's `gather` says what belongs together; the bar offers it, and the view moves only when it is taken.
  - **The agent's points are the flat window's.** A look or an act lays the window flat for that moment (`src/atty/flat.ts`); anything new that measures a window for the agent goes through it.
  - **Movement** is springs that never swing, about a second and a half out and a second home. Reduced motion goes straight there. On a phone the theme is its picture alone.
- **Settings › Appearance** holds Theme, Mode, Background (the rings, or one of the 13 photographs in `lib/wallpapers.ts`, Still lake by default, the one the chat reads best over), Pointer, Sound, Motion and Reset. **Sound** (2026-12-13, `lib/sounds.ts`), on by default: the user's own typing in a text field plays a mechanical keyboard's blue switch, the same for every key: its click and the cap meeting the plate going down, a softer click coming up; each mouse button press and release a click. Made live with Web Audio by default; Key sound can instead play a real blue switch keyboard's recording, each key its own press and release (`public/sounds`, Mechvibes' CherryMX Blue PBT, MIT, its licence beside it); Volume is 30% by default; a script's events, the agent's acts among them, play nothing; touch plays nothing. Check every screen in dark and light, on the rings and on a bright photograph.
- **Vasishta** (added 2026-12-06, the default look since that day: `PREF_DEFAULTS` in `lib/prefs.ts`; a browser that saved a look keeps it) is the desktop's own look. Its rules:
  - **The system is ink, the apps are paper.** The bar, menus, popovers, the spotlight, the app grid and the switcher are dark ink in both modes; windows are white paper in light and near black in dark.
  - **Every app owns one of ten colours.** It is on the app's icon, and inside its window it is the selected place, the open tab, the main button and the focus ring, with a faint wash down the sidebar. The window carries it as `--app` and `--app-action` (`[data-window-app]` in `src/themes/base.css`), which feed `primary` and `ring`, so an app built on the semantic tokens needs nothing more. An app with no colour of its own gets slate.
  - **Saffron is filled once on the screen:** the bar's "Waiting for you", in the accent token.
  - **Windows:** 8px corners; a window not in front dims its title bar to `inset` and its controls.
  - **App colours** (2026-12-12): indigo, blue, teal, green, yellow, orange, red, pink, purple, violet and grey, each tile with a lighter action on dark paper and a deeper one on white; yellow tiles take an ink glyph; the grey system tools act in the system blue.
  - **The chat is the desktop.** It is written on the ground itself, with no sheet and no edge: the rings keep their strong colours in the far corner, so a new chat reads over the calm ones, and once it talks the whole picture dims under it. Apps open as windows over it.
  - **One bar at the top** (moved from the foot on 2026-12-14, so the foot is the chat's box alone) holds the Vasishta menu, the apps, search, what the agent is doing, the clock and the account. Its tooltips open below it. It is flush with the screen's edges and 44px high, as a Linux panel is (2026-12-07), with Apps, search and New chat as icons beside the menu, so nothing stands alone in the middle. New chat (2026-12-14), as Ctrl Shift O and the menu's, starts the new chat where you are: a new tab when a Chats window is in front, else the chat on the ground begun again with the windows minimised. **Every open window has its own button**, its app's icon alone, with the name of what is open in it in the tooltip (2026-12-14): the chat in front (a page says it through `WindowName`, `open.ts`, and what it shows, for the agent's `ps`, through `WindowShows`), the file (`itemName`, `apps/media.ts`), else the page. Chats, Library, Terminal and Settings keep their icon first and in place, with a mark while one of their windows is open (2026-12-11); their windows get no button of their own (2026-12-14); every other window's button follows after a line, in the order it opened. A window flies to and from its own button, and the button's menu minimises and closes that window alone. Buttons are 44px and scroll once more are open than fit, with the one in front kept in view. It stays over the windows. On a phone the bar is on top and the apps are the tabs at the foot.
  - **Every icon is the register's glyph on its app's colour** (2026-12-10): paper on the colour, ink on sand, flat, with no shadow; the colour is `--tile`, set beside `--app` in `src/themes/base.css`, and an app with none is slate. A file in the Library is a paper page (`icons/page.svg`) with the glyph of the app that opens it, in that app's colour. A new app adds only its name to its colour's rule in `src/themes/base.css`.
  - **An installed app's page is told the mode**, light or dark, when it is ready and at each change (`apps/bridge.ts` sets `data-mode` on the page); a package built before 2026-12-06 does not hear it until it is built and installed again.
  - Every word is in JetBrains Mono (2026-12-06).
  - **Pointers** (2026-12-12, `components/os/cursors.ts`): 33 shapes in the Linux manner (a dark body, a white edge, a soft shadow), the set Adwaita and Breeze carry, at 24, 32 or 48px from Settings › Appearance › Pointer; os.css says which shape each place asks for. The busy pointers stay still: a browser cannot animate one. The agent's pointer is the system blue in both modes, with the rishi under it, so it never reads as yours; a click replayed in a chat's step wears the same rishi.
  - **The background is the rings or a photograph** (2026-12-10). Nothing covers a photograph and nothing stands behind the words (2026-12-22): no dim, no blur, no strip, no card. They are written straight on it in the full ink, each letter and icon edged in the ground's colour, as a desktop icon's name is (`src/themes/base.css`).

## 12. Motion

- Motion reports a change of state (started, arrived, settled, failed). Never decoration.
- Three timings, one curve: `--motion-1` 120ms (a control answers), `--motion-2` 200ms (a thing arrives, a hover lift), `--motion-3` 320ms (a region resizes), `--motion-ease`.
- Hover feedback is subtle: a ring that strengthens, an icon that scales to 105%. Never a jump or a colour flash.
- In-flight work shows `<Working>`. Tailwind's `animate-spin`, `pulse`, `bounce`, `ping` are banned.
- Reduced motion (system or Settings) shows the last frame: add `motion-reduce:transition-none` to every transition you write.

## 13. Writing

- Short, plain, human. Say what it is and what to do next.
- Sentence case for everything: titles, buttons, tabs, menu items.
- No em dashes or dashes as punctuation. Use a period, comma or colon.
- Buttons are verbs: Get, Open, Update, Connect, Try again. A menu item that opens a dialog ends with "…".
- Card descriptions are one short line, ideally under 40 characters, ending with a period.
- Numbers: compact for counts (1.2k). Dates, IDs, versions and sizes as they are.
- Use the product's words (memories, chats, services, sandbox, notes), not generic AI words.

## 14. Accessibility

WCAG 2.2 AA on every background and theme, checked with axe, not by eye.

- Text 4.5:1; large text and UI edges 3:1.
- Everything works by keyboard, with a visible focus ring. Never remove focus styles.
- Targets at least 24px; small controls on phones get `.tap`.
- A dense chart (24 hour bars, a sparkline) is a picture, not a row of tiny buttons: mark it `aria-hidden`, let a click on it still work, and make sure every item it points to is reachable in the list beside it (WCAG 2.5.8's equivalent control). The Timeline's day chart works this way.
- Icon-only buttons have an `aria-label`. Decorative glyphs are `aria-hidden`.
- A slider's name is on its thumb as well as the slider (`Slider` forwards `aria-label`): the thumb is what takes focus and what a screen reader announces.
- Live changes use `aria-live="polite"`; errors use `role="alert"`.
- A clickable card has one real link (the name) stretched over it, and its button sits above with `relative z-10`. Never a button inside a link.
- Lists are `ul`/`ol`, sections have a heading or `aria-label`, the current tab or place has `aria-current`.

## 15. Engineering rules that protect the look

- Use tokens and scale classes only. No hex values, no bracketed px font sizes, no one-off shadows.
- Give one-off elements their own class or component; don't borrow a class from another component.
- Never style a bare `span` inside a row that also holds an avatar or badge; scope it.
- `min-w-0` on flex children that truncate; `truncate` or `line-clamp-*` on every user-supplied string.
- Rounded wrappers with sticky children use `overflow-clip`, not `overflow-hidden`.
- A container query (`@2xl:` and friends) reads the nearest ancestor with `@container`, never the element itself. Put `@container` on a wrapper and the responsive classes on its children.
- A panel that grows with content (a move list, a log) beside a fixed-shape view gets a cap and its own scroll, so the view never shrinks as the content grows (Chess: the moves keep to half the height when stacked).
- Put `backdrop-filter` on a `::before` layer, not the element, so its menus can blur too.

## 16. Before you ship a screen

- [ ] Follows the principles and the laws above; one primary action.
- [ ] Tokens only; spacing on the 8px grid (4px only where 8 doesn't fit, no half steps); one card recipe per job.
- [ ] Every heading uses a role class (`type-h1` to `type-h4`, `type-display`, `label-sm`); one H1 per view.
- [ ] DESIGN.md updated with any new app, pattern, rule or lesson from this change.
- [ ] Content padding `p-6` desktop, `p-4` phone; nothing touches an edge or overlaps.
- [ ] Empty, loading, error, filled and long-content states all designed.
- [ ] Works in every theme, dark and light, on the rings and on a photograph, and at 375px with no horizontal scroll.
- [ ] axe passes; keyboard, focus and reduced motion checked.
- [ ] Copy follows section 13.
- [ ] `tsc` and `eslint` pass.
