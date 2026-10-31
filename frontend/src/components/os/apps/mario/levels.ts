// The game's levels, each a grid of tiles fifteen rows tall, built by placing
// ground, blocks, pillars, coins and foes on an empty sky. A letter per tile:
//   .  sky          #  ground       B  brick (breaks from below)
//   *  bonus block  u  spent block  =  stone
//   o  coin         e  walker       k  spiky (no stomping)
//   @  where the hero starts        F  the goal pole's foot
export const TILE = 16;
export const ROWS = 15;

/** A level's colours: its sky, its hills and the faces of its tiles. */
export type Theme = {
  sky: string;
  far: string;
  near: string;
  clouds: boolean;
  ground: string;
  groundTop: string;
  groundDark: string;
  brick: string;
  mortar: string;
  stone: string;
  stoneLight: string;
  stoneDark: string;
};

export type Level = { name: string; theme: Theme; time: number; rows: string[] };

const MEADOW: Theme = {
  sky: "#8fd3f4",
  far: "#a7dcc0",
  near: "#5fb38a",
  clouds: true,
  ground: "#c9844f",
  groundTop: "#6cc24a",
  groundDark: "#8e5a33",
  brick: "#d0663c",
  mortar: "#6e2e1a",
  stone: "#9aa3ad",
  stoneLight: "#d5dbe1",
  stoneDark: "#5b636c",
};

const HOLLOW: Theme = {
  sky: "#16122a",
  far: "#231d40",
  near: "#2f2756",
  clouds: false,
  ground: "#5a4a8a",
  groundTop: "#8a7cc8",
  groundDark: "#382c60",
  brick: "#4b6fa8",
  mortar: "#1d2a4a",
  stone: "#6f6890",
  stoneLight: "#a49ccc",
  stoneDark: "#3e3860",
};

type Grid = string[][];

function sky(width: number): Grid {
  return Array.from({ length: ROWS }, () => Array<string>(width).fill("."));
}

/** Lays text along a row from a column, a letter per tile. */
function stamp(grid: Grid, x: number, y: number, text: string) {
  [...text].forEach((letter, i) => (grid[y][x + i] = letter));
}

/** Ground across the bottom two rows, from a column up to (not into) another. */
function floor(grid: Grid, from: number, to: number) {
  for (let x = from; x < to; x++) {
    grid[13][x] = "#";
    grid[14][x] = "#";
  }
}

/** A stone column standing on the ground, so many tiles tall. */
function pillar(grid: Grid, x: number, height: number) {
  for (let y = 13 - height; y < 13; y++) grid[y][x] = "=";
}

/** A staircase of pillars, climbing or descending a step a column. */
function stairs(grid: Grid, x: number, height: number, up: boolean) {
  for (let i = 0; i < height; i++) pillar(grid, x + i, up ? i + 1 : height - i);
}

function meadow(): string[] {
  const g = sky(210);
  floor(g, 0, 69);
  floor(g, 71, 86);
  floor(g, 89, 140);
  floor(g, 142, 210);
  stamp(g, 3, 12, "@");

  stamp(g, 16, 9, "*");
  stamp(g, 20, 9, "B*B*B");
  stamp(g, 22, 5, "*");
  pillar(g, 28, 2);
  stamp(g, 31, 10, "ooo");
  pillar(g, 38, 3);
  pillar(g, 46, 4);
  stamp(g, 49, 7, "oooo");
  pillar(g, 57, 4);

  stamp(g, 64, 9, "BBB");
  stamp(g, 70, 5, "BBBBBBBB");
  stamp(g, 70, 4, "oooooooo");
  stamp(g, 79, 9, "B*B");

  stamp(g, 94, 9, "*");
  stamp(g, 100, 9, "BB");
  stamp(g, 106, 9, "*..*..*");
  stamp(g, 109, 5, "*");
  stamp(g, 118, 9, "B");
  stamp(g, 121, 5, "BBB");
  stamp(g, 128, 5, "B**B");
  stamp(g, 129, 9, "BB");

  stairs(g, 134, 4, true);
  pillar(g, 138, 4);
  pillar(g, 139, 4);
  pillar(g, 142, 4);
  stairs(g, 143, 4, false);

  stamp(g, 150, 8, "oooo");
  stamp(g, 156, 9, "B*BB*B");
  stamp(g, 162, 10, "ooo");
  stamp(g, 168, 9, "**");

  stairs(g, 178, 8, true);
  pillar(g, 186, 8);
  stamp(g, 196, 12, "F");

  for (const x of [22, 40, 51, 53, 81, 97, 99, 113, 115, 124, 126, 150, 152, 165, 167]) stamp(g, x, 12, "e");
  return g.map((row) => row.join(""));
}

function hollow(): string[] {
  const g = sky(200);
  floor(g, 0, 40);
  floor(g, 43, 80);
  floor(g, 84, 120);
  floor(g, 123, 200);
  for (let x = 6; x < 168; x++) g[2][x] = "B";
  stamp(g, 3, 12, "@");

  pillar(g, 14, 1);
  pillar(g, 18, 2);
  pillar(g, 22, 3);
  pillar(g, 26, 3);
  stamp(g, 23, 8, "ooo");
  stamp(g, 30, 8, "BBBBBB");
  stamp(g, 30, 7, "oooooo");

  stamp(g, 46, 9, "*B*B*");
  stamp(g, 56, 5, "BBBBBBBB");
  stamp(g, 56, 4, "oooooooo");
  stamp(g, 66, 9, "BB*BB");

  stamp(g, 77, 9, "BBBBBBB");
  stamp(g, 78, 8, "ooooo");

  pillar(g, 90, 2);
  stamp(g, 94, 9, "*.*.*");
  pillar(g, 104, 3);
  stamp(g, 108, 6, "BBBB");
  stamp(g, 108, 5, "oooo");
  pillar(g, 114, 4);

  stamp(g, 120, 8, "BBBB");
  stamp(g, 130, 9, "B*B");
  stamp(g, 140, 7, "BBBBBB");
  stamp(g, 140, 6, "o.oo.o");
  stamp(g, 152, 9, "***");
  stamp(g, 160, 10, "oooo");

  stairs(g, 170, 6, true);
  pillar(g, 176, 6);
  stamp(g, 186, 12, "F");

  for (const x of [20, 50, 52, 70, 88, 100, 102, 130, 132, 150, 162]) stamp(g, x, 12, "e");
  for (const x of [34, 60, 96, 144, 158]) stamp(g, x, 12, "k");
  return g.map((row) => row.join(""));
}

export const LEVELS: Level[] = [
  { name: "Meadow", theme: MEADOW, time: 300, rows: meadow() },
  { name: "Hollow", theme: HOLLOW, time: 300, rows: hollow() },
];
