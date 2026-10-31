// The game's pixel art, each sprite drawn as rows of letters: a letter per
// pixel, a dot for none, coloured by its palette. Baked once into small
// canvases that the drawing copies from.

export type Art = Record<"stand" | "run1" | "run2" | "jump" | "walker1" | "walker2" | "spiky1" | "spiky2", HTMLCanvasElement>;

/** The hero: a scout in a teal cap and an orange scarf, facing right. */
const HERO = { K: "#1a1a2e", C: "#1fa59a", S: "#f2c39b", O: "#f07f2e", B: "#2b3a67", W: "#6b3d1f" };

const HERO_TOP = [
  "................",
  ".....CCCCCC.....",
  "....CCCCCCCCC...",
  "....CCKKKKKCCC..",
  "....KSSSSKSS....",
  "...KSSSSSKSSS...",
  "....SSSSSSSS....",
  ".....SSSSSS.....",
  "...OOOOOOOO.....",
  "..BBBOOBBBBO....",
  ".SBBBBBBBBBBS...",
  ".SSBBBBBBBBSS...",
];

const HERO_LEGS = {
  stand: ["...BBBB.BBBB....", "...BBB...BBB....", "..WWWW...WWWW...", "..WWWW...WWWW..."],
  run1: ["..BBBB...BBBB...", ".BBB.......BBB..", "WWWW.......WWWW.", "WWW.........WWW."],
  run2: ["....BBBBBB......", "....BBBBB.......", "....WWWWWW......", "....WWWW........"],
  jump: ["..BBBB..BBBBB...", ".BBB......WWWW..", "WWWW......WWW...", "WWW............."],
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
  };
}
