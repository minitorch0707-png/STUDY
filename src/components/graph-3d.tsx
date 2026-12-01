"use client";

import { useEffect, useRef } from "react";
import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";

/** 3D view of the knowledge map (three.js via react-force-graph-3d, MIT). Frames the whole map once it settles. */
export default function Graph3D(props: Record<string, unknown>) {
  const ref = useRef<ForceGraphMethods | undefined>(undefined);
  const framed = useRef(false);
  useEffect(() => {
    framed.current = false;
  }, [props.graphData]);
  return (
    <ForceGraph3D
      ref={ref as never}
      {...(props as object)}
      onEngineStop={() => {
        if (!framed.current) {
          framed.current = true;
          ref.current?.zoomToFit(700, 40);
        }
      }}
      onNodeClick={(n: object) => {
        const node = n as { x: number; y: number; z: number };
        const d = 80 / Math.hypot(node.x || 1, node.y || 1, node.z || 1);
        ref.current?.cameraPosition({ x: node.x * (1 + d), y: node.y * (1 + d), z: node.z * (1 + d) }, node as never, 900);
        (props.onNodeClick as ((n: object) => void) | undefined)?.(n);
      }}
    />
  );
}
