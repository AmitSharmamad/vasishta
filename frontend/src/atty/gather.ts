// What the agent's gather tool reaches: the scene of a theme that has one (themes/scene.ts). It is
// told what belongs together, offers it to the user, and answers the names it found. Under a theme
// with no scene there is nobody to tell, and the answer is null.
type Gather = (pointers: string[]) => string[];

let gather: Gather | null = null;

export function serveGather(serves: Gather | null): void {
  gather = serves;
}

export const gathered = (pointers: string[]): string[] | null => gather?.(pointers) ?? null;
