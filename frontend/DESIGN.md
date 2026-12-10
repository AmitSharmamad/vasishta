# Vasishta design guidelines

How the Vasishta interface looks, reads and behaves. Read this before building or changing any screen in `frontend/`.

The code holds the values: tokens in `src/app/globals.css`, motion in `src/app/motion.css`, desktop themes in `src/components/os/os.css`, icons in `src/lib/icons.tsx`. This file says how to use them and why.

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
17. Halo, the house style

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

> **The house style is Halo** (decided 2026-11-02, the default look for everyone: a browser that still wore the old default, Slate, moved to Halo once). The desktop is a deep ground lit by soft light in the theme colour, with frosted surfaces over it, flat app colours, and calm chrome. It was the default look until 2026-12-06, when Arch and then, the same day, Vasishta took that place (section 11), and it is the reference for every new screen. The directions it was chosen from are in `design/desktop-directions.html`; the clickable prototype that defined its motion and interactions is `design/halo/index.html`. Section 17 holds its rules.

Vasishta is a calm workspace where an agent works beside you.

- **Personality:** focused, precise, unhurried. Never playful chrome, never "AI magic" styling (no sparkles, no gradient text or buttons, no glow on controls).
- **Name:** always "Vasishta". The mark is the ring glyph in the top bar.
- **One accent, saffron.** It means one thing: *something waits on you* (a question, an approval, a connection to finish). Never a button fill, a decoration or a hover.
- **The main action is ink:** white on dark, near-black on light. Under the Vasishta look it is the colour of the app it stands in (section 11).
- **Light lives on the ground only.** The Halo desktop is lit by soft gradients of the theme colour (section 17); surfaces, cards, buttons and text never glow or carry a gradient. Elevation is a 1px top light (dark) or a soft drop (light).

## 4. Colour

Eleven pigments are the only colours of the interface. Two families sit outside them, each for one job only: the **theme lights** of the Halo ground, and the **app colours** on app icons (both in section 17). The Vasishta look has app colours of its own, used inside the app too (section 11). Components use the semantic tokens, never a pigment by name for meaning.

| Token | Dark | Light | Use |
|---|---|---|---|
| `background` (canvas) | #121317 | #ffffff | Page and window ground |
| `card` | #1a1b21 | #ffffff | Content you read or act on |
| `popover` | #1e1f26 | #ffffff | Menus, dialogs |
| `secondary` | #23242b | #f1f2f4 | Icon tiles, segmented tracks, quiet buttons |
| `inset` | #0c0d11 | #f6f7f9 | Below the page: rails, media wells, thumbnails |
| `foreground` (ink) | #ffffff | #16171b | Primary text, primary button fill |
| `muted-foreground` (dim) | #9fa4ad | #575c66 | Secondary text, meta |
| `faint` | #898d94 | #656a73 | Hints, placeholders (still 4.5:1) |
| `accent` (saffron) | #e9b25c | #9a5800 | Only what waits on you |
| `border` | white 8% | black 9% | Hairlines, card rings |
| `input` | white 35% | black 45% | A field's edge, a hovered card ring (3:1) |
| `wash` | white 5% | black 4.5% | Hover and selected fill |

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

- **Radius:** `sm` 6, `md` 8 (controls, chips), `lg` 10 (list cards, panels), `xl` 14 (dialogs, app cards, featured cards), `full` (pills, dots, avatars). App icon tiles: `rounded-xl` (48px), `rounded-2xl` (64px), `rounded-[1.25rem]` (80px).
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
- One meaning, one glyph. Add a new meaning to the register first, with a comment.
- Stroke 1.75 everywhere. 16px in controls; 24 to 40px on app tiles.
- Service brands use `<Mark slug>` from `src/lib/marks.tsx`.
- No emoji as icons. No decorative icons or dots before titles. No icon on the primary button.
- App icons are flat: a soft tint of the app's colour (about 20%) behind the glyph, the glyph in a lighter tone of the same colour. Never a gradient, bevel, inner highlight or 3D look, which reads old-school.

Key app glyphs: Chats `MessageSquare`, Memories `BrainCircuit`, Timeline `Route`, Notepad `NotebookPen`, Search `Search`, Gallery `FileImage`, Charts `ChartColumn`, Videos `FileVideo`, Store `ShoppingBag`, Library `Bookmark`, Settings `Gear`.

## 9. Components

Reuse before inventing.

- **Primitives** (`src/components/ui`, shadcn): `Button`, `Input`, `Textarea`, `DropdownMenu`, `Popover`, `Dialog`, `Tooltip`… Raw `<button>`, `<input>`, `<textarea>` are banned outside it by lint; restyle with `className`.
- **Building blocks** (`src/components/app`): `RecordList` / `RecordRow`, `EmptyState`, `ErrorState`, `State`, `Menu` (right-click and overflow), `Page` / `PageHeader`, `ListFooter`.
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

**Settings pages: one section per subject.** Short sections with an H2 and one line of what they govern, in the order people look for them (Appearance: Mode, Look, Colour and light, Windows, Dock, Typeface, Motion, Reset). A section only shows when it has something for the current choice (no Windows section for Slate).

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

**Library** (Gallery, Videos): places for type, filter, Grid/List. Grid shows media tiles; List shows `RecordList`. "Add files" is the one primary action; dropping files on the window does the same.

**Documents** and **Slides** (a Word document, a PowerPoint deck): the pages one under another on the window's ground, white as they print in either mode, with the page you are on, the arrows between pages and the zoom in one small bar at the corner (`documents/pages.tsx`, shared by both). Read-only, drawn by `@silurus/ooxml` in the browser; only `.docx` and `.pptx`.

**Charts** (a chart from data): a JSON file of chart.js's own configuration (`type`, `data`, `options`), drawn by chart.js, labels in the window's dim ink. No extension of its own: a JSON file opens in Text Editor, and Charts is one choice under Open with. Data only: nothing in the file runs. A file that is not a chart, or names a type chart.js does not know, says so.

**Open with** (a file's right-click): every app that opens the file, by what each declares in `apps/registry.ts` (an extension, a type, or a type's family), the desktop's first and then the installed packages', as a submenu after the click's own action. A file card in a chat opens in an installed package when its manifest names the type in `default_for` (a `.mid` in Raga), before the desktop's own app. One owner, `apps/open-with.tsx`: the Library's file menu and a chat's file chips and tiles all use it.

**Record page** (a Store listing, an open file): full-bleed (`bare` frame), a 48px bar with a ghost back button naming where it goes ("Store", "Library"), then the content in a centred `max-w-3xl` column.

**Store:** Discover leads with one featured card, then one scrolling shelf per category with "See all". A category page is a grid of app cards. Every card offers exactly one step.

**Search results** (the Search app): sticky bar with the pill search field and the tabs under it; a small result count; one column of results 32px apart (site line, mono path, title link); a numbered pager.

**Music** (and audio anywhere): the library down the left (From chats, then In your sandbox; each row its tile, name and source, the one playing showing three moving bars), Add files or a drop on the window; on the right, Now playing: the artwork in Music's colour with a visualiser that follows the sound (Web Audio analyser, resting under reduced motion), the title (H2) and its source, the scrubber with time left, Previous / Play (the ink circle) / Next through the library, and volume. Empty: "Nothing playing" with the one action that fills it. A chat's audio card is the same player in small: the track's tile and name over the controls on one card, Play as the ink circle (Plyr underneath, so the agent's play, pause and seek still drive it).

**Tool of Thoughts** (the pane beside a chat, from 1024px of room; the stage's width does not count, so it steps aside while a file is open on a smaller screen): the run's ask as its title, the counts under it; the body starts 24px under the header; then the view tabs (Tree, Story, Services) with the tip beside them only where it fits; the tree's filters (turns, Failed, Weak citations) on one bar, with the switch that draws the tree left to right at their end (`thoughtsDirection`, top to bottom by default, kept in this browser); the map; its key (depends on, retry, the judge said no) under the map, as a chart's legend. The header button that opens it is a toggle: filled in ink while the pane is open, so it reads as on, and its tooltip says Hide.

**Manual** (every tool the agent has, renamed from Help on 2026-12-09, at `/manual`): the parts down the left as every app keeps its places (Index, then the parts under their sections, Instructions, Kernel, World and Computer use, the one in view lit); the Index is one search, the parts as cards under their sections, then every tool A to Z; a part is its pages as rows; a page is one reading column (68ch) with its part above the title, On this page beside it when wide, and Next in the part below. Its words are the agent's own: `docs/export.py` writes `docs/manual` from the code (each tool's name, description, fields and traits, and each part of the prompt, word for word), and lib/help.ts reads it, so the app never drifts from what the model is told. A link between pages is the file's own (`schedule.md`), so the same pages read on GitHub.

**Benchmark** (the install tool's benchmark): one place down the sidebar, Install (since 2026-12-08; the other tools' places were taken off for now). The front page is two chart cards, Score (a dot a run, a row a model, on one scale from 0 to 100%) and Cost of a run (a bar a model, the average), then the tasks by kind as cards that fill the width (the name, what it is, how many models ran it), two small kinds side by side in a wide window. No score of a model over all its tasks: the models have not run the same ones. A dot's tooltip names its task and score, and a click opens the task; the dots take no focus, as the list holds every task. A task's page (`task` in the address) and a model's page (`model` beside it) use the window's width, up to `max-w-7xl`, and the same boxes in the same places: Install calls, Config and Security scheme side by side, then APIs as a strip of five counts. On the task's page they say what is needed and its marks, under what the agent is told and how a right run goes, with the detail folded and the models that ran it below (a bar and a score a run, a line where the best possible is). On the model's page they say what one run did: a kept rule is its value and a check, a lost one has a cross, its value in `danger` and what was needed under it. Missing, invented and different operations follow in boxes that scroll inside. Several runs are a segmented control (`run` in the address). A long sign-in (OAuth) takes two columns, with the other two boxes stacked beside it; in a narrow window everything stacks. Marks in the charts and bars are `primary`, so each look draws them its own way. Every mark and value is `benchmark/charts.json` at the repo root (lib/benchmark.ts), which `benchmark/charts.py` writes with the grader's own code; the app holds only the words around them.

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
- **The agent draws nothing.** It makes files, and each file a sandbox run made stands in the talk as a card where it was made, whether or not the steps are unfolded: the step that made it ends its Worked line, the card stands under that line, and the work after it goes on in a Worked line of its own, its step numbers carried on (`cutsOf` in `chat/work.tsx`). A card is the icon the Library gives it and its name, nothing more (`FileCards` in `chat/tools/kit.tsx`). Nothing opens by itself: a click opens the file in its app's window, and a file no app opens goes to the chat's own viewer. Open with lists every app that opens it.
- Right-click a tab: Open in new window, Copy link, Close tab. Several Chats windows can be open; a chat opened from anywhere goes to the Chats window in front.
- The tabs a browser had open come back on the next visit.
- **Closing the last Chats window only hides it**, like a Mac app: its tabs and running chats survive and come back as they were from the dock. Closing an extra Chats window (or "Close all windows") still closes it.
- **Inside a Chats window the chat has no title bar**: the tab names it, so its header is only its actions (Tool of Thoughts, Stage), a 48px bar, and the talk starts right under it.
- **How full the context is**: a 14px ring and the share beside it (`3%`) in the composer's foot, as editors show it; quiet while there is room, warning past 80%, danger past 90%. Its tooltip says the window (`Context 15k of 512k`), then Input, Output and Cached as label and value rows, "Totals for this chat" under them. Tooltips are the popover colours, never inverted: text on one is `popover-foreground` or `muted-foreground`.
- No stage preview or examples beside a new chat: the empty chat is the greeting, the box and a few things to try.

## 11. The desktop

The product is a desktop (`/os`). **Chats is the main app**, first in the dock. The desktop starts with no window open (since 2026-12-06), except Chats when the address names a chat or a draft (`/os?chat=`, `/os?draft=`); Chats opens maximised, and everything else opens as a window over it. The desktop's ground holds a chat of its own; clicking it shows the desktop.

- **The desktop holds a chat.** Under every window the ground is a new chat drawn exactly as a new tab in Chats is: the greeting, the box with + and the model picker, and a few things to try. It stays mounted under the windows, so a turn started there keeps running. It works as a chat in a Chats window does: the bar says Working and Waiting for you for it, the stage takes its room beside it, and once it has talked, New chat at its top left begins another (the one before stays in Chats).
- **"Ask Vasishta" in the spotlight (Ctrl K) sends straight away**, by opening Chats in a new tab. "Ask in a new chat" from a menu only fills the box, because its draft is a starting phrase for you to finish.

- **Top bar:** Vasishta menu, the window in front ("Chats", "Library · Sandbox"), what waits on you; search (Ctrl K), clock, account.
- **Dock:** Chats first, then the primitives (Library, Terminal, pinned services, Settings, Apps). Everything else lives in the app grid and the spotlight.
- **Dock position** (Settings › Appearance › Desktop): Left (default), Bottom or Right; on a phone it is always the tab bar at the foot. Windows keep a 5rem band clear on the dock's side (`BESIDE_DOCK` in `desktop.tsx`). Everything about a tile follows the side: it magnifies along the dock's axis, its running mark sits on the outer edge (left, right or under it), and its name shows on the side away from the edge.
- **Hide the dock** (same section): Always show or Hide automatically (the default since 2026-12-06; a browser that saved a choice keeps it). Tucked, the dock waits just past its edge and the windows take its band too; it slides in when the pointer reaches that edge (within 8px) or the keyboard tabs into it, and leaves 600ms after, never while one of its menus is open. On a phone it never hides.
- **Opening a chat** from anywhere (a link, the spotlight, the Vasishta menu, Ctrl or middle click for a new window) goes through the desktop to the Chats app, never to a page of its own.
- **Windows** open free, except Chats, which opens maximised. Apps opened by address (`/os?open=/help`) open over Chats.
- **A full-screen window fills the desktop edge to edge**: square, no edge, no gap, so the whole space is the work. **A window on half of it keeps an 8px gap and 16px corners**, so two halves still read as two windows over the light.
- **One app per job in the app grid:** Chats is the only way into chats (no separate "Chat" tile).
- **Windows come from their dock tile and go back to it.** Opening, minimising and restoring fly between the window and its app's tile (480ms out, ease-out; 320ms back, ease-in-out; from 12% scale), so a window visibly belongs to its app. Every open app has a tile: the dock's own, or one the dock adds while the app is open (Store, Search, Notepad…), which grows in (200ms) as its window flies out of it, and goes when the last window closes. The flight is decided once the tile exists; an app with no tile rises in place, and reduced motion or a page in the background skips the flight. Minimising holds the window at the tile until it hides (no flash back), and never waits on an animation longer than it lasts.
- **Closing is not minimising.** Flying into the dock means "still there", so a closed window fades and shrinks where it is (160ms, to 96%). If it was its app's last window, the app's temporary dock tile shrinks out with it (200ms, to 40%) instead of blinking away. Chats is the exception: its last window only hides, so closing it flies into its tile like a minimise, which is where it went.
- **An app's own code lives in its folder** under `components/os/apps/` (`gallery/`, `text-editor/`, `music/`, `youtube/`, `charts/`…), the games' way: the view or embed it draws a thing with is there, and the chat imports it from there. The apps that show one thing a chat made (Gallery, Videos, Text Editor, Spreadsheet, Documents, Slides, Excalidraw, Charts, YouTube, Vimeo, Spotify, Maps and the Google apps) share one window, `media-app.tsx`; an app that only shows what a chat made stays out of the app grid (`VIEWERS` in `desktop.tsx`).
- **Adding an app:** an entry in `TILE_APPS` (or `APPS`) in `src/components/os/apps.ts`, a page in `src/app/os/windows.tsx`, a kind in `components/os/apps/desktop-app.tsx`, a frame in `FRAMES` if it has places or a toolbar, and a listing in the Store.
- **The agent's pointer is the desktop's, never an app's** (added 2026-12-07, `src/atty/`): Vasishta's mark with the name `vasishta`, drawn over every window and menu, with a ring where it clicked, the keys it pressed as keycaps, and its last six acts in a row at the foot ("Click Save", "Type Design review"). The agent works at its own speed and never waits for it; a mark stays about a second after the act. A password shows as dots. `act.ts` lands an act and shows it, `land.ts` is the one code that clicks and types, on the desktop's page and, through `apps/bridge.ts`, on every package's; a package built before it has to be built and installed again. Another site's page in a window takes no act. What names a thing is its accessible name, so a control without one shows no word.
- **Naming:** an app is named for what it holds (Notepad, Memories, Timeline). Keep names short and distinct from system features like the global search (Ctrl K).
- **Glass** only for what floats over content: top bar, dock, menus, spotlight. Never on cards.
- **Looks:** Vasishta (the default), Halo, Slate (the solid option), Parchment, Retro, Notebook, Zen and Arch, and the Jarvis palette, each dark and light (Parchment, Notebook and Zen keep their paper or sand in either mode). Build with semantic tokens and every look works. Check at least Vasishta dark and light, Halo dark and light, and Slate dark.
- **Retired looks (2026-11-02):** Minimal (its windows had no background and read through each other, and its flat idea opposed Halo) and Glass (Halo is Glass's frost done right). A browser still on either moves to Halo. Halo still wears `data-look="glass"` under the hood, so Glass's frost rules in os.css stay; they are Halo's now.
- **Notebook** (added 2026-11-02) is everything written by hand in a paper notebook: ruled paper (a faint blue rule every 28px, the red margin line beside the dock, a fine grain), blue-black ballpoint ink (`#1f2a44`), every word in the Kalam hand (code keeps its mono), the yellow highlighter as the wash for hover and selection, an orange pencil (`#a34500`) for what waits on you, and windows, the dock and buttons outlined in pen with slightly uneven corners (a full-screen window stays square). It has no Colour or Typeface section: one paper, one pen. Its tokens sit at the end of os.css, after the faces, so the hand wins over a picked typeface.
- **Zen** (added 2026-11-02) is a raked sand garden, the one look with a real interaction (`zen.tsx`): straight grooves every 12px on a canvas behind the windows, four stones with rings raked around them, and the pointer as the rake. Grooves part around it as it passes (quickly) and settle back (slowly), so a trail stays for a moment, and they never cross. A cloud's shadow crosses every two minutes. Windows are washi paper, solid, in warm charcoal ink; answers read in Newsreader; persimmon (`#a3401a`) is what waits on you. Under reduced motion the garden is drawn once and holds still, with no cloud; in the background it draws nothing. Grooves stay light (22%) so text over the sand keeps 4.5:1 (axe can't read a canvas, so this was computed: dim 5.4:1, faint 4.5:1 on the darkest groove). No Colour section.
- **Vasishta** (added 2026-12-06, the default look since that day: `PREF_DEFAULTS` in `lib/prefs.ts`; a browser that saved a look keeps it) is the desktop's own look. Its rules:
  - **The system is ink, the apps are paper.** The bar, menus, popovers, the spotlight, the app grid and the switcher are dark ink in both modes; windows are white paper in light and deep slate in dark.
  - **Every app owns one of ten colours.** It is on the app's icon, and inside its window it is the selected place, the open tab, the main button and the focus ring, with a faint wash down the sidebar. The window carries it as `--app` and `--app-action` (`[data-window-app]` in `vasishta.css`), which feed `primary` and `ring`, so an app built on the semantic tokens needs nothing more. An app with no colour of its own gets slate.
  - **Saffron is filled once on the screen:** the bar's "Waiting for you".
  - **The chat is the desktop.** It is written on the ground itself, with no sheet and no edge: the rings keep their strong colours in the far corner, so a new chat reads over the calm ones, and once it talks the whole picture dims under it. Apps open as windows over it.
  - **One bar at the foot** holds the Vasishta menu, the apps, search, what the agent is doing, the clock and the account. It is flush with the screen's edges and 44px high, as a Linux panel is (2026-12-07), with Apps and search as icons beside the menu, so nothing stands alone in the middle. **Every open window has its own button**, its app's icon and the name of what is open in it: the chat in front (a page says it through `WindowName`, `open.ts`), the file (`itemName`, `apps/media.ts`), else the page. Chats, Library, Terminal and Settings keep an icon while they have no window; other apps' windows follow in the order they opened. A window flies to and from its own button, and the button's menu minimises and closes that window alone. Buttons are 220px, share the room as more open, show the icon alone once a name no longer reads, and then scroll, with the one in front kept in view. It stays over the windows. On a phone the bar is on top and the apps are the tabs at the foot.
  - **Icons are drawn for it**, one SVG an app and one a kind of file, in `components/os/icons/`. A new app adds its SVG there and its line in `vasishta.css`.
  - **An installed app's page is told the mode**, light or dark, when it is ready and at each change (`apps/bridge.ts` sets `data-mode` on the page); a package built before 2026-12-06 does not hear it until it is built and installed again.
  - Every word is in JetBrains Mono, as under Arch (2026-12-06). No Colour, Dock or Typeface section.
- **Arch** (added 2026-11-16, restyled 2026-12-02, the default look for a part of 2026-12-06) is a riced Arch Linux desktop: a dark forest drawn as an SVG in os.css (trunks in four depths, fog between them, under a dark veil), floating windows with 8px corners and a soft shadow (full screen stays square), a title bar a step lighter than the body with Close as a red circle, a translucent status bar with search as a pill, small round dock keys filled with each app's colour (Halo's list, shared) with the one in front ringed in cyan, cyan (`#61afef`) for the main action and focus, and every word in JetBrains Mono. It has parts of its own (`arch.tsx`): a desktop menu that cascades as Openbox's does, and a fetch block the Terminal prints as it opens. Its bar holds only the Vasishta menu on the left (the workspace dots and the modules were taken off on 2026-12-06). Dark whatever the mode; saffron still means what waits on you. No Colour section. Its tokens sit at the end of os.css, after the faces, so the mono wins over a picked typeface.
- **Slate** is the solid look, no transparency: the desktop sits a step lighter than the windows (+0.08 lightness in dark, -0.06 in light, or a 5% veil over a patterned background; a photo stays as it is), and windows carry a clear edge and a real shadow, the one in front strongest. It is the choice for older machines and for anyone who dislikes see-through surfaces.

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

## 17. Halo, the house style

Halo is Glass's frosted surfaces over a ground lit by the theme colour. Its code: `src/components/os/halo.tsx` (presets, the lights) and the Halo section of `src/components/os/os.css`. The desktop wears Glass's look plus `data-halo` and its options, so every frosted surface is Glass's own and only the light is Halo's.

**The ground**
- Near-black (`#0d0e13` to `#0b0c10`) with a breath of the key light at the top; in light mode, pale (`#f7f8fb` to `#eef0f4`) with daylight-soft lights.
- Three lights per theme: **key** (the theme's main hue), **counter** (a warm neighbour), **bridge** (a hue between them, through the middle). They blend into one field, never two spots.
- Each light fades over eight eased steps mixed in OKLab, blurred 64px (the bridge 96px), with a soft vignette at the edges and fine grain to dither banding.
- The lights drift slowly (64s, 78s and 92s, alternating, with a slight turn), and a faint fourth light follows the pointer. Under reduced motion they hold still and the pointer light goes.

**Theme colours and compositions.** A theme differs in where its light falls, as well as in colour:

| Colour | Key | Counter | Bridge | Light position |
|---|---|---|---|---|
| Graphite | `#7c98ce` | `#e2ac60` | `#6c749c` | Corners |
| Ocean | `#3a80ec` | `#2cb6c4` | `#605cd6` | Horizon |
| Forest | `#34a074` | `#b8b658` | `#267c8c` | Diagonal |
| Plum | `#9668e4` | `#de6c9c` | `#5c58cc` | Centre |
| Ember | `#e4623e` | `#eca652` | `#aa3e5c` | Sunset |
| Custom | your three | | | your choice of the five |

Changing theme glides the colours (1.6s) and the positions (1.8s) instead of jumping.

**Appearance options (Halo)**
- **Colour:** the five presets or Custom. Custom has three colour fields (a swatch that opens the picker, and an editable hex), **Surprise me** (a harmonious set and a random position), and **Light position** with a live preview of each.
- **Light:** Subtle (×0.55), Balanced (×1), Vivid (×1.45) on every light's opacity.
- **Window gradient** (on by default): the key and counter lights show faintly in window pages.
- **Theme accents** (off by default): the theme colour on the dock's open-app marks, the edge of the window in front, and the current chat tab, in dark and light alike (light mixes the colour deeper, toward black, so it reads on white). Saffron stays reserved for what waits on you.
- Blur and Window contents work as in Glass.

**Surfaces**
- Bars, the dock, menus and dialogs: Glass's frost in the theme colour.
- **Window pages are nearly opaque** (94%, or 100% with Window contents: Solid). Overlapping windows must never read through each other; only a hint of the light shows.
- The window in front: a brighter top edge tinted by the key light and a deeper shadow. Never dim the windows behind (their text must keep its contrast).
- The dock is a floating pill.
- **The top bar has no hairline.** It is the frost as a soft vertical gradient (78% at the top to 22%), fading into the desktop.
- **Shadows go on what floats, never on icons.** Windows, menus, dialogs and the dock keep their shadow, since depth is what separates them. App icons are flat tints with no shadow; a tint plus a shadow reads as 3D.

**App colours.** Every app owns one colour, used only on its icon, flat: the tile is the colour at 22% (16% on white), the glyph the colour mixed 45% toward white (78% toward black in light mode). Never a gradient, bevel or 3D icon.

| App | Colour | App | Colour |
|---|---|---|---|
| Chats | `#3b7bea` | Store | `#8a63e6` |
| Library | `#d0742f` | Timeline | `#c2477a` |
| Notepad | `#2f9e6a` | Gallery | `#3b9be0` |
| Memories | `#1f9a9a` | Videos | `#d65a5a` |
| Music | `#d65a9a` | Maps | `#2f9e6a` |
| Benchmark | `#1f9a9a` | Charts | `#6a6fe0` |
| Vimeo | `#2fa8c9` | Spotify | `#3aa35a` |
| Google Calendar | `#2f86c9` | Google Docs | `#4a6fd6` |
| Google Sheets | `#2e9c5b` | Google Slides | `#d98a2b` |
| Google Drive | `#8c7ad6` | Documents | `#4f7fe6` |
| Slides | `#e0703f` | | |
| Browser | `#3a80ec` | | |
| Terminal, Settings, Apps, others | `#8c93a3` | | |

The colours apply wherever an app's icon shows: the dock, the app grid and a window's title bar (`:is([data-dock-tile], [data-app-icon])[data-app="…"]` in os.css, the name being the app's label in kebab case). A new app gets a colour here and in os.css, distinct from its neighbours. Games share Library's orange; GitHub is neutral, Slack is `#c2477a`.

**Motion.** 120ms for a control, 200ms for things arriving, 320ms for regions, 1.2 to 1.8s for the light. Light only ever moves slowly; nothing in the chrome pulses for decoration.

**Don't**
- Don't put the light inside cards, buttons or text: it lives on the ground.
- Don't use the theme colour for actions or status; actions are ink, status uses the state colours, waiting is saffron.
- Don't lower window opacity to show more light.

## 16. Before you ship a screen

- [ ] Follows the principles and the laws above; one primary action.
- [ ] Tokens only; spacing on the 8px grid (4px only where 8 doesn't fit, no half steps); one card recipe per job.
- [ ] Every heading uses a role class (`type-h1` to `type-h4`, `type-display`, `label-sm`); one H1 per view.
- [ ] DESIGN.md updated with any new app, pattern, rule or lesson from this change.
- [ ] Content padding `p-6` desktop, `p-4` phone; nothing touches an edge or overlaps.
- [ ] Empty, loading, error, filled and long-content states all designed.
- [ ] Works in Halo dark and light (and Slate dark), and at 375px with no horizontal scroll.
- [ ] Under Halo, overlapping windows never read through each other.
- [ ] axe passes; keyboard, focus and reduced motion checked.
- [ ] Copy follows section 13.
- [ ] `tsc` and `eslint` pass.
