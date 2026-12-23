"use client";

import type { FacebookLayout } from "@/lib/planner/facebookLayouts";

/** Lays tiles out the way Facebook shows a multi-photo post; each tile's content comes from `children(index)`. */
export function FacebookLayoutGrid({
  layout,
  children,
  gap = 2,
  className = "",
}: {
  layout: FacebookLayout;
  children: (index: number) => React.ReactNode;
  gap?: number;
  className?: string;
}) {
  return (
    <div className={`grid ${className}`} style={{
        gridTemplateColumns: layout.columns,
        gridTemplateRows: layout.rows,
        gridAutoFlow: layout.rows ? "column" : undefined,
        aspectRatio: layout.aspect ? `${layout.aspect[0]} / ${layout.aspect[1]}` : undefined,
        gap,
      }}>
      {layout.tiles.map((tile, i) => (
        <div
          key={i}
          className="relative overflow-hidden min-h-0 min-w-0"
          style={{
            gridColumn: tile.column ? `${tile.column} / span ${tile.col ?? 1}` : tile.col ? `span ${tile.col}` : undefined,
            gridRow: tile.row ? `span ${tile.row}` : undefined,
            aspectRatio: tile.fill ? undefined : `${tile.ratio[0]} / ${tile.ratio[1]}`,
          }}
        >
          {children(i)}
        </div>
      ))}
    </div>
  );
}
