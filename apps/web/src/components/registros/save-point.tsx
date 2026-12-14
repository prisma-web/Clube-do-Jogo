"use client";

import type { CSSProperties } from "react";
import { SAVE_POINT_IMPACT_MS, SAVE_POINT_SPARKS } from "@clube-do-jogo/domain";

export function SavePoint() {
  return (
    <span aria-hidden className="save-point" style={{ "--save-point-impact": `${SAVE_POINT_IMPACT_MS}ms` } as CSSProperties}>
      <span className="save-point-clip">
        <span className="save-point-flash" />
        <span className="save-point-shine" />
      </span>
      <span className="save-point-ring" />
      {SAVE_POINT_SPARKS.map((spark, index) => (
        <span key={index} className="save-point-spark" style={{ left: `${spark.left}%`, top: `${spark.top}%`, width: spark.size, height: spark.size, "--spark-x": `${spark.x}px`, "--spark-y": `${spark.y}px` } as CSSProperties} />
      ))}
    </span>
  );
}
