// The one icon register. Every glyph the web face draws is named here by what
// it means, and nowhere else may import an icon set (eslint enforces it), so
// one meaning wears one glyph on every page. Three tiers: Lucide for the
// everyday nouns, states and actions; the architecture's own glyphs
// (components/glyphs.tsx), drawn on Lucide's grid; and service marks
// (lib/marks.tsx). A new meaning is added here first — /styleguide renders
// this register, so it shows up there with nothing else to touch.
//
// Stroke is set once for all of them in globals.css (`svg.lucide`).
import {
  AlarmClock,
  AppWindow,
  Archive,
  ArrowDown,
  ArrowDownUp,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpFromLine,
  ArrowUpRight,
  AudioLines,
  Bell,
  BookOpen,
  Bot,
  Brain,
  BrainCircuit,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Circle,
  CircleDot,
  CircleX,
  CircleCheck,
  CircleMinus,
  CirclePause,
  CircleDashed,
  CircleAlert,
  Columns2,
  Copy,
  CornerDownRight,
  Cpu,
  Database,
  Download,
  Ellipsis,
  Grip,
  CircleHelp,
  Palette,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileAudio,
  FileCheck2,
  FileCode2,
  FileImage,
  FileQuestion,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FolderOpen,
  GitBranch,
  Earth,
  Globe,
  HardDrive,
  Hash,
  History,
  Inbox,
  Info,
  KeyRound,
  LayoutGrid,
  LayoutList,
  Library,
  ListChecks,
  ListTodo,
  Lock,
  LogIn,
  LogOut,
  type LucideIcon,
  Maximize2,
  Menu,
  MessageCircleQuestion,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Network,
  Orbit,
  Package,
  PanelLeft,
  PanelRightOpen,
  Monitor,
  MonitorPlay,
  ChartColumn,
  Map as MapGlyph,
  Paperclip,
  Pause,
  Pencil,
  PictureInPicture2,
  Presentation,
  Play,
  Plus,
  Radio,
  RotateCcw,
  RotateCw,
  Ruler,
  Scan,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Settings as Gear,
  Square,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  SquareCheck,
  SquareTerminal,
  StepForward,
  Trash2,
  TriangleAlert,
  Unplug,
  UserRound,
  Video,
  Webhook,
  Wrench,
  Zap,
  NotebookPen,
  Route,
  Blocks,
  SlidersHorizontal,
  X,
  PenTool,
  Shapes,
  Workflow,
  ZoomIn,
  ZoomOut,
  Plug,
  Upload,
  BookMarked,
  CircleUserRound,
  Keyboard,
  Box,
  ShoppingBag,
  Gamepad2,
  Bike,
  ChessKnight,
  Grid3x3,
  Puzzle,
  Activity,
  Bomb,
  BookOpenText,
  Calendar,
  ChartCandlestick,
  Clapperboard,
  FilePenLine,
  Film,
  GitMerge,
  House,
  Images,
  Landmark,
  Mail,
  MessageCircleHeart,
  MessagesSquare,
  MousePointer2,
  Music,
  NotebookTabs,
  Piano,
  Plane,
  Sheet,
  SquareCode,
  Umbrella,
  Waypoints,
} from "lucide-react";
import {
  ActionSpace,
  Call,
  ChatNew,
  ChatStop,
  ChatTell,
  ContextWindow,
  Door,
  Forget,
  Grant,
  Grpc,
  Install,
  Kernel,
  Mongodb,
  Pointer,
  Postgres,
  Protocol,
  Recall,
  Remember,
  Revise,
  Rings,
  Sqlite,
  Syscall,
  TimerAdd,
  TimerOff,
  Timers,
  Turn,
  Uninstall,
  Update,
  Upstream,
} from "@/components/glyphs";

/** Any glyph in the register — Lucide's component shape. */
export type IconType = LucideIcon;

/** Every glyph by meaning. Keys are typed, so a misspelt meaning fails tsc. */
export const Icons = {
  // ── states ────────────────────────────────────────────────────────────
  // (running is not a glyph: it is <Working/> from components/motion)
  Check, // ok · passed · selected
  Error: CircleX, // failed
  // A record's state as an icon in a list's State column (components/app/state-icon.tsx), one per tone:
  StateOk: CircleCheck, // well: live, done, connected
  StateWarn: CircleAlert, // someone has to act (shown with its word too)
  StatePaused: CirclePause, // parked, waiting on a person
  StateBusy: CircleDashed, // in flight
  StateOff: CircleMinus, // quiet on purpose: stopped, off
  Warning: TriangleAlert,
  Info,
  NeedsYou: UserRound, // a person is waited on — drawn in saffron
  Locked: Lock, // gated · needs sign-in

  // ── places and things ─────────────────────────────────────────────────
  Chat: MessageSquare,
  Agent: Bot, // the operator agent (named Brain)
  Model: Cpu,
  Thinking: Brain,
  Memory: BrainCircuit, // what the agent keeps across chats: its thoughts
  Notepad: NotebookPen, // the desktop's Notepad: the notes the agent wrote, read-only
  Chats: History,
  Journey: Route, // the timeline of chats and what links them
  Desktop: Monitor, // the desktop itself, beside the views Earth steps back to
  Universe: Earth, // all the agent works with, seen from outside the desktop
  Procedure: ListChecks, // a memory of kind procedure
  Web: Globe,
  BaseUrl: Globe, // where a service is called
  Rest: ArrowLeftRight,
  Webhook, // a webhook
  Subscriptions: Zap, // the standing triggers: webhooks and timers
  Search,
  Docs: BookOpen,
  Help: CircleHelp, // the desktop's Help: the user and developer guides, as a system names them
  Keyboard, // the keyboard shortcuts sheet
  Game: Gamepad2, // the desktop's Mario
  Chess: ChessKnight, // the desktop's Chess
  TicTacToe: Grid3x3, // the desktop's Tic Tac Toe
  Sudoku: Puzzle, // the desktop's Sudoku
  Bike, // the desktop's Throttle
  Corpus: Library,
  Library: FolderOpen, // the desktop's Library: the sandbox's files and the places beside them
  Services: Blocks, // the services the agent is connected to
  Toolkit: Package,
  Tools: Wrench, // tool calls as a whole · an unknown tool
  Notifications: Bell,
  Timer: AlarmClock, // a timer, the clock's trigger
  TimerOff, // a timer removed
  Reminders: AlarmClock,
  ReminderOff: TimerOff, // a reminder cancelled
  Schedule: CalendarClock, // a reminder's schedule
  List: ListTodo, // a list of pending things
  Loop: Orbit,
  Settings: Gear,
  Preferences: SlidersHorizontal, // the console's own settings (General)
  Benchmarks: Ruler,
  Architecture: Network,
  Playground: Columns2,
  History,
  User: CircleUserRound, // your account; the bare person (NeedsYou) is what waits on you
  Channel: Hash,
  Database, // a store · cached tokens
  TokensIn: ArrowDownToLine,
  TokensOut: ArrowUpFromLine,

  // ── tools and syscalls ────────────────────────────────────────────────
  Bash: SquareTerminal,
  Folder: FolderOpen,
  Sandbox: Box, // the sandbox's files: what the tools gave the agent and its runs left
  Store: ShoppingBag, // the Store: the packages it offers to install
  HostFolder: HardDrive, // a folder on the host, granted read-only
  Spawn: GitBranch,
  Fold: ChevronsDownUp,
  Unfold: ChevronsUpDown,
  Offload: Archive,
  Read: ScrollText,
  Remember, // memory's family: a bookmark, with the verb in its corner
  Recall,
  Forget,
  Revise,
  Ask: MessageCircleQuestion,
  Done: FileCheck2,
  Stream: AudioLines,
  Radio,
  Video,

  // ── security ──────────────────────────────────────────────────────────
  Permission: ShieldCheck, // permission mode · a check passed
  AskPermission: ShieldAlert,
  Denied: ShieldOff,
  Credential: KeyRound,
  Connect: Plug, // a service gets its credential
  SignIn: LogIn,
  SignOut: LogOut,
  Show: Eye,
  Hide: EyeOff,

  // ── files ─────────────────────────────────────────────────────────────
  FileText,
  FileCode: FileCode2,
  FileSheet: FileSpreadsheet,
  FileImage,
  FileVideo,
  FileAudio,
  FileDiagram: Workflow,
  FileBoard: Shapes,
  FileSketch: PenTool,
  FileSlides: Presentation, // a slide deck
  File,

  // ── actions ───────────────────────────────────────────────────────────
  Copy,
  Download,
  External: ExternalLink, // leaves the app
  Open: ArrowUpRight, // opens a page inside the app
  Retry: RotateCw,
  Replay: RotateCcw,
  Enlarge: Maximize2,
  Shrink: Minimize2,
  Minimise: Minus, // a desktop window folds away into the dock
  Maximise: Square, // a desktop window fills the desktop: a square, as desktops draw it
  Restore: Copy, // a filled desktop window goes back to its own size: two stacked squares
  Repository: BookMarked, // a code repository, as GitHub draws one; the branch is Spawn's
  Issue: CircleDot, // an issue in a repository
  OpenPanel: PanelRightOpen,
  Window: AppWindow, // opens in its app's own desktop window
  Stage: MonitorPlay, // the chat's stage: where what the agent made plays, beside the talk
  Map: MapGlyph, // a map or a route
  Chart: ChartColumn, // a chart drawn from data
  PictureInPicture: PictureInPicture2,
  Close: X, // close · remove · clear
  Add: Plus,
  Edit: Pencil,
  Delete: Trash2,
  More: Ellipsis,
  Sort: ArrowDownUp, // the order a list is in
  ViewGrid: LayoutGrid, // a list shown as tiles
  ViewList: LayoutList, // a list shown as rows
  ReadAll: CheckCheck, // every notification marked as read
  Appearance: Palette, // Settings › Appearance: mode, look, background, motion
  AppGrid: Grip, // every app, as a phone or GNOME lays them out: the dock's Apps tile
  NewChat: ChatNew, // a chat with a plus: the user's new chat and the agent's new tool alike
  Send: ArrowUp,
  Attach: Paperclip,
  Upload, // a file goes up to the app
  ZoomIn,
  ZoomOut,
  Fit: Scan, // a zoomed view back to its whole
  Menu,
  Sidebar: PanelLeft, // the rail collapses · expands

  // ── direction ─────────────────────────────────────────────────────────
  ChevronRight, // goes somewhere: opens a record, the next page. Never unfolds in place
  Disclose: ChevronDown, // unfolds in place: turns 180° open. Never goes somewhere
  ChevronLeft,
  ChevronDown, // a menu opens
  ChevronUp,
  ArrowRight, // go on to
  ArrowLeft, // go back to
  ArrowDown, // jump to latest · flows into
  Reply: CornerDownRight,

  // ── media ─────────────────────────────────────────────────────────────
  Play,
  Pause,
  Stop: Square, // halts what plays or runs, inside its round button; a record's Stop is a word, not this
  Step: StepForward,
  Previous: SkipBack, // the one before in a list of plays
  Next: SkipForward,
  Volume: Volume2,
  Muted: VolumeX,
  Mic,
  MicOff,

  // ── choices ───────────────────────────────────────────────────────────
  RadioOff: Circle,
  RadioOn: CircleDot,
  CheckboxOff: Square,
  CheckboxOn: SquareCheck,

  // ── empty and lost ────────────────────────────────────────────────────
  Empty: Inbox,
  Disconnected: Unplug,
  NotFound: FileQuestion,

  // ── the architecture's own (components/glyphs.tsx) ────────────────────
  Rings,
  ContextWindow,
  Kernel,
  Syscall,
  Protocol,
  Upstream, // a service on the far side
  Call,
  Turn,
  Pointer,
  ActionSpace,
  Door, // where a person decides — drawn in saffron
  Grant,

  // The tools' families: one base each, the verb a mark in its corner (components/glyphs.tsx).
  Install, // services: a package
  Update,
  Uninstall,
  TimerAdd, // timers: an alarm clock
  Timers,
  ChatTell, // chats as processes: a chat, with NewChat

  ChatStop,
  Processes: MessagesSquare, // every running chat
  Join: GitMerge, // a forked chat comes back; the fork is Spawn's
  Grpc, // a request, its answers as a stream
  Graph: Waypoints, // a query over a graph
  Postgres, // the databases: a cylinder, with what each holds in its corner (a table, a file, a document)
  Sqlite,
  Mongodb,
  Python: SquareCode, // the sandbox's other language, beside Bash
  Mouse: MousePointer2, // the agent's pointer

  // The apps' own glyphs, each the one thing its app holds.
  Images, // Gallery
  Film, // Videos
  Music,
  Piano, // Raga
  Activity, // System Monitor
  Bomb, // Fuse
  Manual: BookOpenText,
  TextEditor: FilePenLine,
  Sheet, // Spreadsheet, Sheets

  // The packages' glyphs, for the apps installed from .agent files (apps.ts PACKAGES).
  Bank: Landmark,
  Calendar,
  Home: House,
  Insurance: Umbrella,
  Cinema: Clapperboard,
  Mail,
  Notes: NotebookTabs,
  Messages: MessageCircleHeart,
  Market: ChartCandlestick,
  Travel: Plane,
} satisfies Record<string, IconType>;

export type IconName = keyof typeof Icons;
