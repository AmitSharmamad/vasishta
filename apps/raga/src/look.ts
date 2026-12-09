// The window's stylesheet: the Vasishta look's paper and slate (os/vasishta.css) with
// Raga's rose, and a colour for each instrument, in light and dark. It is written out,
// not as utility classes: the package build compiles only those the frontend's own
// code names (apps/build.ts).
export const LOOK = `
:root{color-scheme:dark;--background:#1d1f28;--foreground:#f1f2f7;--card:#262935;--muted-foreground:#b0b5c5;--secondary:#343846;--secondary-foreground:#f1f2f7;--border:#323643;--input:#7c8396;--field:#1d1f28;--wash:#343846;--wash-foreground:#f1f2f7;--primary:#f293ac;--primary-foreground:#14161f;--ring:#f293ac;
--t0:#f293ac;--t1:#86c1ee;--t2:#d69be0;--t3:#6cc7c1;--t4:#e3c48f;--t5:#8ccb93;--t6:#f09d82;--t7:#a7b0f6}
:root[data-mode=light]{color-scheme:light;--background:#fff;--foreground:#1b1e2e;--card:#f4f5f8;--muted-foreground:#5a6073;--secondary:#e8eaf0;--secondary-foreground:#1b1e2e;--border:#e4e6ed;--input:#8c92a3;--field:#fff;--wash:#e8eaf0;--wash-foreground:#1b1e2e;--primary:#b5385d;--primary-foreground:#fff;--ring:#b5385d;
--t0:#cf5577;--t1:#3d84bf;--t2:#84478f;--t3:#1f8a86;--t4:#a67a32;--t5:#4f9a5b;--t6:#d0694a;--t7:#4a56b0}
body{background:var(--background);color:var(--foreground);font-family:"JetBrains Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:14px;line-height:1.45;overflow:hidden}
.rg{height:100%;display:flex;flex-direction:column}
.rg *,.rg-stop *{min-width:0}
.rg-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--border)}
.rg-play{width:80px}
.rg-at{display:flex;align-items:center;gap:8px;margin:0 8px;color:var(--muted-foreground);white-space:nowrap}
.rg-at input{width:56px;height:32px;text-align:center;color:var(--foreground)}
.rg-bar h1{flex:1;font-weight:500;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-bar p{color:var(--muted-foreground);white-space:nowrap}
.rg-held{padding:8px 16px;background:var(--card);border-bottom:1px solid var(--border)}
.rg-body{flex:1;min-height:0;display:grid;grid-template-columns:216px minmax(0,1fr)}
.rg-tracks{overflow-y:auto;padding:8px;background:var(--card);border-right:1px solid var(--border)}
.rg-tracks li{display:grid;grid-template-columns:12px minmax(0,1fr) auto;align-items:center;column-gap:8px;min-height:48px;padding:0 0 0 8px}
.rg-tracks li::before{content:"";width:12px;height:12px;border-radius:3px;background:var(--c);grid-row:1/span 2}
.rg-name{grid-column:2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-tracks small{grid-column:2;grid-row:2;font-size:12.64px;color:var(--muted-foreground)}
.rg-tracks button{grid-column:3;grid-row:1/span 2;padding:0 8px;color:var(--muted-foreground)}
.rg-roll{position:relative;cursor:pointer;overflow:hidden}
.rg-roll canvas{position:absolute;inset:0;width:100%;height:100%}
.rg-line{position:absolute;top:0;bottom:0;left:0;width:2px;background:var(--primary);pointer-events:none}
.rg-stop{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center}
.rg-stop h1{font-size:18px;font-weight:600;overflow-wrap:anywhere}
.rg-stop p{max-width:44ch;color:var(--muted-foreground)}
@media(max-width:640px){.rg-bar h1{order:-1;flex-basis:100%;text-align:left}.rg-body{grid-template:auto minmax(0,1fr)/minmax(0,1fr)}.rg-tracks{display:flex;max-height:72px;overflow:auto hidden;border:0;border-bottom:1px solid var(--border)}.rg-tracks li{flex:none;width:184px}}
`;
