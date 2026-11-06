// The game's levels, each a grid of tiles fifteen rows tall, built by placing
// ground, blocks, pillars, coins and foes on an empty sky. A letter per tile:
//   .  sky          #  ground       B  brick (breaks from below)
//   *  bonus block  c  charm block  u  spent block  =  stone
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

const DUNES: Theme = {
  sky: "#f4c99a",
  far: "#e8b07a",
  near: "#d18f5a",
  clouds: true,
  ground: "#e0b26c",
  groundTop: "#f2d08a",
  groundDark: "#b8864a",
  brick: "#c4693a",
  mortar: "#6e321a",
  stone: "#b89a78",
  stoneLight: "#e6d0b0",
  stoneDark: "#7a6048",
};

const FROST: Theme = {
  sky: "#1d2b4f",
  far: "#2c3e6b",
  near: "#3e5486",
  clouds: false,
  ground: "#9fb8d6",
  groundTop: "#eef6ff",
  groundDark: "#6c87ab",
  brick: "#5f86b8",
  mortar: "#24406a",
  stone: "#8aa0bc",
  stoneLight: "#d4e2f2",
  stoneDark: "#4a5d78",
};

const SUMMIT: Theme = {
  sky: "#c86a6a",
  far: "#9a4f6a",
  near: "#6d3a5c",
  clouds: true,
  ground: "#7a5a48",
  groundTop: "#a0b45a",
  groundDark: "#4e382c",
  brick: "#a8503a",
  mortar: "#4a1e16",
  stone: "#8a8090",
  stoneLight: "#c4bccc",
  stoneDark: "#544c5c",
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
  stamp(g, 22, 5, "c");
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
  stamp(g, 109, 5, "c");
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

  stamp(g, 46, 9, "cB*B*");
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
  stamp(g, 152, 9, "*c*");
  stamp(g, 160, 10, "oooo");

  stairs(g, 170, 6, true);
  pillar(g, 176, 6);
  stamp(g, 186, 12, "F");

  for (const x of [20, 50, 52, 70, 88, 100, 102, 130, 132, 150, 162]) stamp(g, x, 12, "e");
  for (const x of [34, 60, 96, 144, 158]) stamp(g, x, 12, "k");
  return g.map((row) => row.join(""));
}

/** Sand under a peach sky: short gaps between pillars, the first spikies out in the open. */
function dunes(): string[] {
  const g = sky(220);
  floor(g, 0, 50);
  floor(g, 53, 90);
  floor(g, 93, 128);
  floor(g, 131, 168);
  floor(g, 171, 220);
  stamp(g, 3, 12, "@");

  stamp(g, 14, 9, "*");
  stamp(g, 18, 9, "B*cB");
  stamp(g, 18, 5, "oooo");
  pillar(g, 26, 2);
  stamp(g, 29, 8, "ooo");
  pillar(g, 32, 3);
  stamp(g, 38, 9, "BBBBB");
  stamp(g, 39, 5, "B*B");
  pillar(g, 48, 2);
  pillar(g, 54, 2);

  stamp(g, 60, 10, "oooo");
  stairs(g, 64, 3, true);
  stamp(g, 72, 8, "BB*BB");
  stamp(g, 73, 4, "ooo");
  pillar(g, 88, 3);
  pillar(g, 94, 3);

  stamp(g, 100, 9, "*.*.*");
  stamp(g, 110, 9, "BBBBB");
  stamp(g, 112, 5, "c");
  stamp(g, 118, 10, "oooo");
  pillar(g, 126, 4);

  stamp(g, 140, 9, "B*B*B");
  stamp(g, 150, 10, "ooo");
  stairs(g, 156, 4, true);
  stairs(g, 160, 4, false);

  stamp(g, 178, 9, "**");
  stamp(g, 182, 10, "ooo");
  stairs(g, 190, 8, true);
  pillar(g, 198, 8);
  stamp(g, 206, 12, "F");

  for (const x of [22, 30, 44, 58, 62, 78, 84, 98, 104, 116, 122, 138, 146, 152, 176, 182]) stamp(g, x, 12, "e");
  for (const x of [70, 108, 144, 184]) stamp(g, x, 12, "k");
  return g.map((row) => row.join(""));
}

/** Snow at night: wide gaps crossed on floating stone ledges. */
function frost(): string[] {
  const g = sky(220);
  floor(g, 0, 40);
  floor(g, 48, 80);
  floor(g, 86, 120);
  floor(g, 128, 160);
  floor(g, 165, 220);
  stamp(g, 3, 12, "@");

  stamp(g, 10, 9, "B*BcB");
  stamp(g, 18, 9, "BBBBBB");
  stamp(g, 19, 6, "oooo");
  pillar(g, 30, 2);
  pillar(g, 34, 3);
  pillar(g, 38, 4);
  stamp(g, 42, 10, "====");
  stamp(g, 42, 8, "oooo");

  stamp(g, 52, 9, "*B*");
  stamp(g, 56, 5, "BBBB");
  stamp(g, 56, 4, "oooo");
  stamp(g, 66, 9, "B**B");
  pillar(g, 74, 3);
  stamp(g, 82, 10, "==");
  stamp(g, 82, 8, "oo");

  stamp(g, 90, 9, "*.*");
  stamp(g, 96, 9, "BBBB");
  stamp(g, 97, 5, "c");
  stamp(g, 104, 10, "ooo");
  stairs(g, 110, 4, true);
  pillar(g, 114, 4);
  stamp(g, 122, 10, "====");
  stamp(g, 122, 8, "oooo");

  stamp(g, 132, 9, "B*B*B");
  stamp(g, 142, 9, "***");
  stamp(g, 148, 9, "BBBBBB");
  stamp(g, 149, 6, "oooo");
  pillar(g, 158, 2);
  stamp(g, 161, 11, "===");

  stamp(g, 170, 9, "*B*");
  stamp(g, 176, 10, "ooo");
  stairs(g, 190, 8, true);
  pillar(g, 198, 8);
  stamp(g, 206, 12, "F");

  for (const x of [16, 26, 36, 52, 60, 64, 70, 92, 100, 106, 134, 138, 146, 152, 172, 176]) stamp(g, x, 12, "e");
  for (const x of [58, 102, 140, 168, 184]) stamp(g, x, 12, "k");
  return g.map((row) => row.join(""));
}

/** The last climb at dusk: more gaps, more spikies, a tall stair to the pole. */
function summit(): string[] {
  const g = sky(230);
  floor(g, 0, 30);
  floor(g, 33, 62);
  floor(g, 66, 100);
  floor(g, 104, 138);
  floor(g, 141, 170);
  floor(g, 174, 230);
  stamp(g, 3, 12, "@");

  stamp(g, 10, 9, "*c*");
  stamp(g, 16, 10, "ooo");
  pillar(g, 22, 2);
  pillar(g, 26, 3);
  pillar(g, 29, 4);

  stamp(g, 36, 9, "BBBB");
  stamp(g, 37, 5, "*");
  stamp(g, 44, 8, "B*B*B");
  stairs(g, 52, 4, true);
  pillar(g, 56, 4);
  stairs(g, 57, 4, false);
  stamp(g, 63, 10, "==");

  stamp(g, 70, 9, "BBBBBBBB");
  stamp(g, 70, 5, "oooooooo");
  stamp(g, 84, 9, "*..*..*");
  stamp(g, 87, 5, "*");
  pillar(g, 92, 2);
  pillar(g, 96, 3);
  pillar(g, 99, 3);
  stamp(g, 101, 9, "==");

  stamp(g, 108, 9, "BB");
  stamp(g, 112, 9, "BBBBB");
  stamp(g, 114, 5, "c");
  stamp(g, 120, 10, "oooo");
  stairs(g, 126, 4, true);
  pillar(g, 130, 4);
  pillar(g, 131, 4);
  stairs(g, 132, 4, false);

  stamp(g, 144, 9, "B*B*B");
  stamp(g, 150, 6, "ooo");
  stamp(g, 156, 9, "***");
  pillar(g, 164, 3);
  pillar(g, 168, 4);
  stamp(g, 171, 10, "==");

  stamp(g, 178, 9, "B*B");
  stamp(g, 184, 10, "oooo");
  stairs(g, 192, 8, true);
  pillar(g, 200, 8);
  stamp(g, 216, 12, "F");

  for (const x of [14, 19, 34, 40, 46, 48, 68, 72, 80, 86, 90, 106, 110, 118, 122, 146, 150, 154, 160, 180, 186]) stamp(g, x, 12, "e");
  for (const x of [42, 76, 88, 116, 148, 158, 182, 188]) stamp(g, x, 12, "k");
  return g.map((row) => row.join(""));
}

export const LEVELS: Level[] = [
  { name: "Meadow", theme: MEADOW, time: 300, rows: meadow() },
  { name: "Hollow", theme: HOLLOW, time: 300, rows: hollow() },
  { name: "Dunes", theme: DUNES, time: 300, rows: dunes() },
  { name: "Frost", theme: FROST, time: 300, rows: frost() },
  { name: "Summit", theme: SUMMIT, time: 350, rows: summit() },
];
