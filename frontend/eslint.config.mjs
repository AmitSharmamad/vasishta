import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The primitive layer is the only place a raw control may be written. Every
// page and vasishta/ component composes src/components/ui/* — that is what keeps
// focus rings, density, hover states and radius identical on every leaf.
const RAW_CONTROLS = {
  button: "<Button> from @/components/ui/button",
  input: "<Input> (or <Checkbox>/<Switch>) from @/components/ui",
  select: "<Select> from @/components/ui/select",
  textarea: "<Textarea> from @/components/ui/textarea",
  table: "<Table> from @/components/ui/table",
  label: "<Label> from @/components/ui/label",
  dialog: "<Dialog>/<AlertDialog>/<Sheet> from @/components/ui",
};

// Motion has one home (src/app/motion.css + src/components/motion.tsx): a
// spinner is <Working/>, a loading surface breathes with .placeholder-breathe.
// Tailwind's own looping animations would bring back sixteen spinners that
// each look slightly different.
const ANIMATE = /\banimate-(spin|pulse|bounce|ping)\b/;
const LOOSE_MOTION = [
  {
    selector: `Literal[value=${ANIMATE}]`,
    message: "Use <Working/> or a named class from src/app/motion.css — not Tailwind's animate-spin/pulse/bounce/ping.",
  },
  {
    selector: `TemplateElement[value.raw=${ANIMATE}]`,
    message: "Use <Working/> or a named class from src/app/motion.css — not Tailwind's animate-spin/pulse/bounce/ping.",
  },
];

// A state's colour is a meaning (success · warning · danger · paused · info,
// mapped from the state word in src/lib/status.ts), never a pigment. The
// pigments stay only where colour is a category — code and HTTP-method
// highlighting.
const PIGMENT = /\b(text|bg|border|ring|fill|stroke|decoration|outline)-(moss|ochre|madder|murrey|verdigris)\b/;
const PIGMENT_STATES = [
  {
    selector: `Literal[value=${PIGMENT}]`,
    message: "State colours are meanings: text-success/warning/danger/paused/info (lib/status.ts) — not a pigment.",
  },
  {
    selector: `TemplateElement[value.raw=${PIGMENT}]`,
    message: "State colours are meanings: text-success/warning/danger/paused/info (lib/status.ts) — not a pigment.",
  },
];
// The chat console shows the chat its address names (components/chat/console.tsx).
// It moves its own address only through `rename`; a raw history call anywhere
// else in the chat leaves the shown chat behind the address bar.
const CHAT_ADDRESS = [
  {
    selector: "CallExpression[callee.object.property.name='history'][callee.property.name=/^(push|replace)State$/]",
    message: "Move the chat's address through the console's `rename` (or a Link / openNewChat) — a raw history call leaves the shown chat behind the address bar.",
  },
];
const SYNTAX_HOMES = [
  "src/components/chat/code.tsx",
  "src/components/chat/code-view.tsx",
  "src/components/chat/request.tsx",
  "src/components/chat/tools/rest.tsx",
];

const RAW_CONTROL_RULES = Object.entries(RAW_CONTROLS).map(([tag, use]) => ({
  selector: `JSXOpeningElement > JSXIdentifier[name='${tag}']`,
  message: `Raw <${tag}> is banned outside src/components/ui — use ${use}.`,
}));

// Icons have one home: the register in src/lib/icons.tsx (Lucide + the
// architecture glyphs) and src/lib/marks.tsx (service marks). Importing an
// icon set anywhere else is how one meaning ends up with four glyphs.
const ICON_HOMES = ["src/lib/icons.tsx", "src/lib/marks.tsx", "src/components/glyphs.tsx"];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.tsx"],
    ignores: ["src/components/ui/**"],
    rules: {
      "no-restricted-syntax": ["error", ...RAW_CONTROL_RULES, ...LOOSE_MOTION, ...PIGMENT_STATES],
    },
  },
  {
    files: ["src/components/chat/**/*.tsx", "src/app/chat/**/*.tsx"],
    rules: { "no-restricted-syntax": ["error", ...RAW_CONTROL_RULES, ...LOOSE_MOTION, ...PIGMENT_STATES, ...CHAT_ADDRESS] },
  },
  {
    files: ["src/**/*.ts"],
    rules: { "no-restricted-syntax": ["error", ...PIGMENT_STATES] },
  },
  {
    files: ["src/components/ui/**/*.tsx"],
    rules: { "no-restricted-syntax": ["error", ...LOOSE_MOTION, ...PIGMENT_STATES] },
  },
  {
    files: SYNTAX_HOMES,
    rules: { "no-restricted-syntax": ["error", ...RAW_CONTROL_RULES, ...LOOSE_MOTION] },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: ICON_HOMES,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              message: "Take the glyph from the register: import { Icons } from \"@/lib/icons\" (add the meaning there first).",
            },
          ],
          patterns: [
            {
              group: ["@icons-pack/*"],
              message: "Service marks come from <Mark slug=… /> in @/lib/marks.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
