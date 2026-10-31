// The cookies Settings › Appearance leaves (lib/appearance.tsx) and the root
// layout reads to draw <html data-mode data-motion> before any script runs.
// Plain constants, apart from the client module, so the server can read them.
export const MODE_COOKIE = "vasishta-mode";
export const MOTION_COOKIE = "vasishta-motion";
export const THEME_COOKIE = "vasishta-theme";
