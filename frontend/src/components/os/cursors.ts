// The desktop's pointers, drawn for it in the Linux desktop's own manner: a dark body with a
// white edge and a soft shadow under it, a badge in the corner where a shape adds a meaning.
// Thirty-three shapes, the set GNOME's Adwaita and KDE's Breeze carry. Each is drawn on a 24
// unit grid and handed to the browser at the size chosen in Settings › Appearance, its hotspot
// scaled with it; os.css says which shape each place asks for.

/** A pointer: its name in os.css (--cursor-<name>), its hotspot on the 24 grid, its drawing. */
type Pointer = [name: string, hotspot: [number, number], drawing: string];

/** The soft shadow under every pointer. */
const SHADOW =
  "<defs><filter id='s' x='-30%' y='-30%' width='160%' height='160%'><feGaussianBlur in='SourceAlpha' stdDeviation='0.9'/><feOffset dx='0.4' dy='1'/><feComponentTransfer><feFuncA type='linear' slope='0.45'/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in='SourceGraphic'/></feMerge></filter></defs>";

const POINTERS: Pointer[] = [
  ["arrow", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["hand", [10, 2], "<path d='M9 3.2a1.4 1.4 0 0 1 2.8 0v6.2h.3V8.2a1.4 1.4 0 0 1 2.8 0v1.4h.3a1.4 1.4 0 0 1 2.8.2v.8a1.4 1.4 0 0 1 2.8.3v4.8c0 3.4-2.4 5.9-5.9 5.9h-1.7c-2 0-3.4-.8-4.5-2.4l-3.4-5a1.5 1.5 0 0 1 2.4-1.8L9 14.6z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["text", [12, 12], "<path d='M8.5 3.5h2.2c.6 0 1 .3 1.3.7.3-.4.7-.7 1.3-.7h2.2v1.6h-1.6c-.6 0-.9.3-.9.9v12c0 .6.3.9.9.9h1.6v1.6h-2.2c-.6 0-1-.3-1.3-.7-.3.4-.7.7-1.3.7H8.5v-1.6h1.6c.6 0 .9-.3.9-.9V6c0-.6-.3-.9-.9-.9H8.5z' fill='#0b0e13' stroke='#fff' stroke-width='1.1' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["grab", [12, 12], "<path d='M7.2 12.6V8.4a1.4 1.4 0 0 1 2.8 0v2.4-5.6a1.4 1.4 0 0 1 2.8 0v5.2-6a1.4 1.4 0 0 1 2.8 0v6.3-4.4a1.4 1.4 0 0 1 2.8 0v8.4c0 3.4-2.3 5.8-5.7 5.8h-1.4c-2 0-3.3-.8-4.4-2.4L4.7 14a1.4 1.4 0 0 1 2.2-1.6z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["grabbing", [12, 12], "<path d='M7 10.5a1.6 1.6 0 0 1 3.1-.4 1.6 1.6 0 0 1 3-.2 1.6 1.6 0 0 1 3 .3 1.6 1.6 0 0 1 2.9 1v4.2c0 3-2.2 5.1-5.2 5.1h-1.6c-2 0-3.3-.8-4.3-2.4L5.6 15a1.5 1.5 0 0 1 1.4-2.2z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["not-allowed", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><circle cx='16.5' cy='17' r='4.6' fill='#fff'/><circle cx='16.5' cy='17' r='3.5' fill='none' stroke='#c93a43' stroke-width='1.6'/><path d='M14 19.5l5-5' stroke='#c93a43' stroke-width='1.6'/>"],
  ["ew-resize", [12, 12], "<g transform='rotate(0 12 12)'><path d='M2.5 12l4.5-4.5v3h10v-3l4.5 4.5-4.5 4.5v-3h-10v3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["ns-resize", [12, 12], "<g transform='rotate(90 12 12)'><path d='M2.5 12l4.5-4.5v3h10v-3l4.5 4.5-4.5 4.5v-3h-10v3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["nwse-resize", [12, 12], "<g transform='rotate(45 12 12)'><path d='M2.5 12l4.5-4.5v3h10v-3l4.5 4.5-4.5 4.5v-3h-10v3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["nesw-resize", [12, 12], "<g transform='rotate(-45 12 12)'><path d='M2.5 12l4.5-4.5v3h10v-3l4.5 4.5-4.5 4.5v-3h-10v3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["col-resize", [12, 12], "<g transform='rotate(0 12 12)'><path d='M10.4 4h3.2v16h-3.2z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><path d='M1.5 12l4-3.6v7.2zM22.5 12l-4-3.6v7.2z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["row-resize", [12, 12], "<g transform='rotate(90 12 12)'><path d='M10.4 4h3.2v16h-3.2z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><path d='M1.5 12l4-3.6v7.2zM22.5 12l-4-3.6v7.2z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["move", [12, 12], "<path d='M12 1.8l3.4 3.6h-2.1v5.3h5.3V8.6l3.6 3.4-3.6 3.4v-2.1h-5.3v5.3h2.1L12 22.2l-3.4-3.6h2.1v-5.3H5.4v2.1L1.8 12l3.6-3.4v2.1h5.3V5.4H8.6z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["progress", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><circle cx='17' cy='17' r='4.4' fill='#0b0e13' stroke='#fff' stroke-width='1.2'/><path d='M17 13.8a3.2 3.2 0 0 1 3.2 3.2' stroke='#fff' stroke-width='1.6' fill='none'/>"],
  ["wait", [12, 12], "<circle cx='12' cy='12' r='8' fill='#0b0e13' stroke='#fff' stroke-width='1.4'/><path d='M12 6a6 6 0 0 1 6 6' stroke='#fff' stroke-width='2.2' fill='none' stroke-linecap='round'/>"],
  ["help", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><circle cx='17' cy='17' r='4.6' fill='#0b0e13' stroke='#fff' stroke-width='1.2'/><path d='M15.5 15.7a1.6 1.6 0 1 1 2.2 1.5c-.5.2-.7.5-.7 1' fill='none' stroke='#fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/><circle cx='17' cy='19.6' r='.6' fill='#fff'/>"],
  ["copy", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><circle cx='17' cy='17' r='4.6' fill='#0b0e13' stroke='#fff' stroke-width='1.2'/><path d='M17 14.7v4.6M14.7 17h4.6' fill='none' stroke='#fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/>"],
  ["alias", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><circle cx='17' cy='17' r='4.6' fill='#0b0e13' stroke='#fff' stroke-width='1.2'/><path d='M15.2 19c0-2.2 1.1-3.3 3.2-3.3M17.2 14.3l1.4 1.4-1.4 1.4' fill='none' stroke='#fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/>"],
  ["context-menu", [3, 2], "<path d='M3.5 2.5v15.6l3.9-3.6 2.6 5.8 2.3-1-2.6-5.7h5.3z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><rect x='12.6' y='12.6' width='8.8' height='8.8' rx='1.4' fill='#0b0e13' stroke='#fff' stroke-width='1.2'/><path d='M14.8 15.3h4.4M14.8 17h4.4M14.8 18.7h4.4' fill='none' stroke='#fff' stroke-width='1.1' stroke-linecap='round' stroke-linejoin='round'/>"],
  ["crosshair", [12, 12], "<path d='M12 2.5v6.5M12 15v6.5M2.5 12H9M15 12h6.5' fill='none' stroke='#fff' stroke-width='3.4' stroke-linecap='round'/><path d='M12 2.5v6.5M12 15v6.5M2.5 12H9M15 12h6.5' fill='none' stroke='#0b0e13' stroke-width='1.5' stroke-linecap='round'/><circle cx='12' cy='12' r='1.3' fill='#0b0e13' stroke='#fff' stroke-width='1'/>"],
  ["cell", [12, 12], "<path d='M9.4 3.4h5.2v6h6v5.2h-6v6H9.4v-6h-6V9.4h6z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/>"],
  ["vertical-text", [12, 12], "<g transform='rotate(90 12 12)'><path d='M8.5 3.5h2.2c.6 0 1 .3 1.3.7.3-.4.7-.7 1.3-.7h2.2v1.6h-1.6c-.6 0-.9.3-.9.9v12c0 .6.3.9.9.9h1.6v1.6h-2.2c-.6 0-1-.3-1.3-.7-.3.4-.7.7-1.3.7H8.5v-1.6h1.6c.6 0 .9-.3.9-.9V6c0-.6-.3-.9-.9-.9H8.5z' fill='#0b0e13' stroke='#fff' stroke-width='1.1' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["zoom-in", [10, 10], "<circle cx='10' cy='10' r='6.3' fill='#0b0e13' stroke='#fff' stroke-width='1.3'/><path d='M14.8 14.8l5.6 5.6' fill='none' stroke='#fff' stroke-width='3.4' stroke-linecap='round'/><path d='M14.8 14.8l5.6 5.6' fill='none' stroke='#0b0e13' stroke-width='1.5' stroke-linecap='round'/><path d='M10 7.4v5.2M7.4 10h5.2' fill='none' stroke='#fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/>"],
  ["zoom-out", [10, 10], "<circle cx='10' cy='10' r='6.3' fill='#0b0e13' stroke='#fff' stroke-width='1.3'/><path d='M14.8 14.8l5.6 5.6' fill='none' stroke='#fff' stroke-width='3.4' stroke-linecap='round'/><path d='M14.8 14.8l5.6 5.6' fill='none' stroke='#0b0e13' stroke-width='1.5' stroke-linecap='round'/><path d='M7.4 10h5.2' fill='none' stroke='#fff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/>"],
  ["all-scroll", [12, 12], "<path d='M12 2.5l3.2 3.4H8.8zM12 21.5l-3.2-3.4h6.4zM2.5 12l3.4-3.2v6.4zM21.5 12l-3.4 3.2V8.8z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/><circle cx='12' cy='12' r='2' fill='#0b0e13' stroke='#fff' stroke-width='1.2'/>"],
  ["n-resize", [12, 12], "<g transform='rotate(0 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["e-resize", [12, 12], "<g transform='rotate(90 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["s-resize", [12, 12], "<g transform='rotate(180 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["w-resize", [12, 12], "<g transform='rotate(270 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["ne-resize", [12, 12], "<g transform='rotate(45 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["se-resize", [12, 12], "<g transform='rotate(135 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["sw-resize", [12, 12], "<g transform='rotate(225 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
  ["nw-resize", [12, 12], "<g transform='rotate(315 12 12)'><path d='M12 2.8l4.6 4.6h-3.1v7.8h-2.9V7.4H7.4z M6.5 18.2h11v2.6h-11z' fill='#0b0e13' stroke='#fff' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/></g>"],
];

/** The sizes a pointer can be drawn at, in pixels; 24 is the default, as on the Linux desktops. */
export const POINTER_SIZES = ["24", "32", "48"] as const;
export type PointerSize = (typeof POINTER_SIZES)[number];

/** Every pointer as the CSS variable os.css reads (--cursor-arrow and the rest), at `size`. */
export function pointerVariables(size: PointerSize): [string, string][] {
  const px = Number(size);
  return POINTERS.map(([name, [x, y], drawing]) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${px}' height='${px}' viewBox='0 0 24 24'>${SHADOW}<g filter='url(#s)'>${drawing}</g></svg>`;
    const at = (n: number) => Math.round((n * px) / 24);
    return [`--cursor-${name}`, `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${at(x)} ${at(y)}`];
  });
}
