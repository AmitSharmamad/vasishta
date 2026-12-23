import dynamic from "next/dynamic";
import type { Look } from "..";

/** Its scene comes only with this theme: under every other none of it is loaded. */
const Scene = dynamic(() => import("./scene").then(({ EarthScene }) => EarthScene), { ssr: false });

export const earth: Look = { label: "Earth", bar: "top", Scene };
