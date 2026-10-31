"use client";

// An image with a magnifier: react-zoom-pan-pinch around a plain <img> —
// wheel or pinch to zoom, drag to pan, double-click to step in, and three
// controls for the mouse-less. Client-only (pointer/gesture APIs): imported
// through next/dynamic with ssr:false from file-viewer.tsx.
import { Icons } from "@/lib/icons";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import { Button } from "@/components/ui/button";

export function ImageView({ url, alt }: { url: string; alt: string }) {
  return (
    <TransformWrapper minScale={0.5} maxScale={8} centerOnInit doubleClick={{ step: 0.7 }}>
      {({ zoomIn, zoomOut, resetTransform }) => (
        <div className="relative flex min-h-0 flex-1 bg-wash">
          <TransformComponent wrapperClass="!h-full !w-full" contentClass="!h-full !w-full items-center justify-center p-4">
            {/* next/image can't serve this: the bytes need the session cookie,
                which the optimizer won't send — a plain <img> rides it. Scripts
                in SVGs never run under <img>, so inline display stays inert. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={alt} className="max-h-full max-w-full rounded-lg object-contain shadow-field" />
          </TransformComponent>
          <div className="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-md border border-border bg-popover p-0.5 shadow-raised">
            <Button variant="ghost" size="icon-xs" onClick={() => zoomOut()} aria-label="Zoom out">
              <Icons.ZoomOut />
            </Button>
            <Button variant="ghost" size="icon-xs" onClick={() => resetTransform()} aria-label="Reset zoom">
              <Icons.Replay />
            </Button>
            <Button variant="ghost" size="icon-xs" onClick={() => zoomIn()} aria-label="Zoom in">
              <Icons.ZoomIn />
            </Button>
          </div>
        </div>
      )}
    </TransformWrapper>
  );
}
