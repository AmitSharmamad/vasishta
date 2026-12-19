// Server components in a test: every async component in the tree is awaited first, as Next does on the server.
import { cloneElement, isValidElement, type ReactNode } from "react";

type AsyncComponent = (props: object) => Promise<ReactNode>;

function isAsync(type: unknown): type is AsyncComponent {
  return typeof type === "function" && type.constructor.name === "AsyncFunction";
}

/** The tree with each async component replaced by what it rendered. */
export async function resolved(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolved));
  if (!isValidElement(node)) return node;
  if (isAsync(node.type)) return resolved(await node.type(node.props as object));
  const { children } = node.props as { children?: ReactNode };
  if (children === undefined) return node;
  if (Array.isArray(children)) return cloneElement(node, undefined, ...(await Promise.all(children.map(resolved))));
  return cloneElement(node, undefined, await resolved(children));
}
