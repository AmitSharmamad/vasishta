// The game's pixel art, each sprite drawn as rows of letters: a letter per
// pixel, a dot for none, coloured by its palette. Baked once into small
// canvases that the drawing copies from.

type Pose = "stand" | "run1" | "run2" | "jump";

/** The hero's poses, the foes' steps, and the poses again with the charm's glow in the scarf. */
export type Art = Record<Pose | "walker1" | "walker2" | "spiky1" | "spiky2", HTMLCanvasElement> & { glow: Record<Pose, HTMLCanvasElement> };

/** The hero: a scout in a teal cap and an orange scarf, facing right. */
const HERO = {
  K: "#1a1a2e", // outline and eye
  C: "#1fa59a", // cap
  D: "#137a72", // cap shade and brim
  H: "#4a2a14", // hair
  S: "#f2c39b", // skin
  T: "#d9a27b", // skin shade
  O: "#f07f2e", // scarf
  P: "#c45f1c", // scarf shade
  B: "#2b3a67", // tunic and trousers
  N: "#1d2849", // their shade
  W: "#6b3d1f", // boots
};

/** The charged scout: the scarf burns the charm's pale cyan. */
const GLOW = { ...HERO, O: "#9af0ff", P: "#2fb8d8" };

const HERO_TOP = [
  "......KKKKK.....",
  "....KKCCCCCKK...",
  "...KCCCCCCCCDK..",
  "...KDDDDDDDDDDK.",
  "...KHHSSKSSKKK..",
  "..KHSSSSKSSSSK..",
  "..KHHSSSSSSSTK..",
  "...KKSSSSTTKK...",
  "...KOOOOOOOOK...",
  "..KPOOPBBBBBK...",
  ".KSBBBBBBBBBBSK.",
  ".KTNBBBBBBBBNTK.",
];

const HERO_LEGS = {
  stand: ["..KNBBBKBBBNK...", "..KBBBK.KBBBK...", ".KWWWWK.KWWWWK..", ".KKKKKK.KKKKKK.."],
  run1: ["..KBBBK..KBBBK..", ".KBBBK....KBBNK.", "KWWWK......KWWK.", "KKKK.......KKKK."],
  run2: ["...KBBBBBBK.....", "....KBBBNK......", "...KWWWWWK......", "...KKKKKK......."],
  jump: ["..KBBBK.KBBBBK..", ".KBBBK....KWWWK.", "KWWWK.....KKKK..", "KKKK............"],
};

/** A walker: a red beetle that trundles along and turns at walls. */
const WALKER = { K: "#241726", R: "#c2453a", Y: "#f2d36b", W: "#f4f1e8" };

const WALKER_BODY = [
  "................",
  "................",
  "................",
  "................",
  "......KKKK......",
  "....KKRRRRKK....",
  "...KRRYRRYRRK...",
  "..KRRRRRRRRRRK..",
  "..KRRYRRRRYRRK..",
  ".KRRRRRRRRRRRRK.",
  ".KKKKKKKKKKKKKK.",
  ".KWWKKKKKKKKWWK.",
  "..KKKKKKKKKKKK..",
];

/** A spiky: a violet urchin whose back can't be stomped. */
const SPIKY = { K: "#1b1430", P: "#7a58b8", L: "#a888e0", G: "#ecebf2", W: "#f4f1e8" };

const SPIKY_BODY = [
  "................",
  "................",
  "................",
  "...G...G...G....",
  "...GG..GG..GG...",
  "..KPPKKPPKKPPK..",
  ".KPLLPPLLPPLLPK.",
  ".KPPPPPPPPPPPPK.",
  "GKPPPPPPPPPPPPKG",
  ".KPPWWPPPPWWPPK.",
  ".KPPKWPPPPKWPPK.",
  "..KPPPPPPPPPPK..",
  "...KKKKKKKKKK...",
];

const FEET = {
  one: ["..KKK......KKK..", ".KKK........KKK.", "................"],
  two: ["....KKK..KKK....", "....KKK..KKK....", "................"],
};

function image(rows: string[], palette: Record<string, string>): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(...rows.map((row) => row.length));
  canvas.height = rows.length;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  rows.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      const colour = palette[letter];
      if (!colour) return;
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  return canvas;
}

export function bake(): Art {
  return {
    stand: image([...HERO_TOP, ...HERO_LEGS.stand], HERO),
    run1: image([...HERO_TOP, ...HERO_LEGS.run1], HERO),
    run2: image([...HERO_TOP, ...HERO_LEGS.run2], HERO),
    jump: image([...HERO_TOP, ...HERO_LEGS.jump], HERO),
    walker1: image([...WALKER_BODY, ...FEET.one], WALKER),
    walker2: image([...WALKER_BODY, ...FEET.two], WALKER),
    spiky1: image([...SPIKY_BODY, ...FEET.one], SPIKY),
    spiky2: image([...SPIKY_BODY, ...FEET.two], SPIKY),
    glow: {
      stand: image([...HERO_TOP, ...HERO_LEGS.stand], GLOW),
      run1: image([...HERO_TOP, ...HERO_LEGS.run1], GLOW),
      run2: image([...HERO_TOP, ...HERO_LEGS.run2], GLOW),
      jump: image([...HERO_TOP, ...HERO_LEGS.jump], GLOW),
    },
  };
}
