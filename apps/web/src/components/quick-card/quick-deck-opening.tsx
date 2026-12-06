"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { QUICK_DECK_ENTRANCE as T, quickCardSeed } from "@clube-do-jogo/domain";
import { QuickCardBack } from "./quick-card";

export type DeckPose = {
  readonly x: number;
  readonly y: number;
  readonly rotate: number;
  readonly scale: number;
};

const GAP_Z = 3.2;

type Pose = { x: number; y: number; z: number; r: number; s: number };

const transformOf = ({ x, y, z, r, s }: Pose) =>
  `translate3d(${x}px, ${y}px, ${z}px) rotate(${r}deg) scale(${s})`;

export function QuickDeckOpening({
  ids,
  renderFront,
  stack,
  dim,
  reduced,
  stackRef,
  headerRef,
  controlsRef,
  onDone,
}: {
  ids: readonly string[];
  renderFront: (id: string) => ReactNode;
  stack: readonly DeckPose[];
  dim: readonly number[];
  reduced: boolean;
  stackRef: RefObject<HTMLElement | null>;
  headerRef: RefObject<HTMLElement | null>;
  controlsRef: RefObject<HTMLElement | null>;
  onDone: () => void;
}) {
  const pileRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dimRefs = useRef<(HTMLDivElement | null)[]>([]);
  const done = useRef(onDone);
  useLayoutEffect(() => {
    done.current = onDone;
  });

  useLayoutEffect(() => {
    const animations: Animation[] = [];
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      window.removeEventListener("keydown", end, true);
      window.removeEventListener("pointerdown", end, true);
      animations.forEach((animation) => animation.cancel());
      done.current();
    };
    const start = () => {
      if (ended) return;
      const run = (
        element: Element | null | undefined,
        frames: Keyframe[],
        options: KeyframeAnimationOptions,
      ) => {
        if (!element) return;
        animations.push(element.animate(frames, { fill: "both", ...options }));
      };
      const buttons = Array.from(
        controlsRef.current?.querySelectorAll("[data-choice]") ?? [],
      );
      if (reduced) {
        const fade = { duration: T.reducedDuration, easing: "ease-out" };
        run(stackRef.current, [{ opacity: 0 }, { opacity: 1 }], fade);
        run(headerRef.current, [{ opacity: 0 }, { opacity: 1 }], fade);
        buttons.forEach((button) =>
          run(button, [{ opacity: 0 }, { opacity: 1 }], fade),
        );
      } else {
        const slot = (depth: number): Pose => {
          const place = stack[Math.min(depth, stack.length - 1)];
          return {
            x: place.x,
            y: place.y,
            z: -depth * GAP_Z,
            r: place.rotate,
            s: place.scale,
          };
        };
        const total = T.flipAt + T.flipDuration;
        const at = (ms: number) => ms / total;
        run(
          pileRef.current,
          [
            {
              transform:
                "translateY(0) translateZ(0) rotateY(-180deg) rotateZ(0deg) scale(1)",
              offset: 0,
            },
            {
              transform:
                "translateY(0) translateZ(0) rotateY(-180deg) rotateZ(0deg) scale(1)",
              offset: at(T.flipAt),
            },
            {
              transform: `translateY(-30px) translateZ(70px) rotateY(-95deg) rotateZ(-4deg) scale(${1 + T.flipLift})`,
              offset: at(T.flipAt + T.flipDuration * 0.45),
            },
            {
              transform:
                "translateY(-8px) translateZ(20px) rotateY(-14deg) rotateZ(1.2deg) scale(1.03)",
              offset: at(T.flipAt + T.flipDuration * 0.78),
            },
            {
              transform:
                "translateY(0) translateZ(0) rotateY(0deg) rotateZ(0deg) scale(1)",
              offset: 1,
            },
          ],
          { duration: total, easing: "linear" },
        );
        ids.forEach((id, depth) => {
          const seed = quickCardSeed(id);
          const tight: Pose = {
            x: ((seed % 7) - 3) * 0.5,
            y: (((seed >>> 3) % 5) - 2) * 0.5,
            z: -depth * GAP_Z,
            r: (((seed >>> 6) % 9) - 4) * 0.35,
            s: 1,
          };
          const side = (seed >>> 4) % 2 ? 1 : -1;
          const off: Pose = {
            x: side * (40 + (seed % 60)),
            y: 520,
            z: tight.z,
            r: side * (14 + ((seed >>> 8) % 16)),
            s: 0.92,
          };
          const element = cardRefs.current[depth];
          run(
            element,
            [
              { transform: transformOf(off) },
              { transform: transformOf(tight) },
            ],
            {
              duration: T.dealDuration,
              delay: T.dealStart + depth * T.dealStagger,
              easing: "cubic-bezier(.18,.9,.28,1.04)",
            },
          );
          run(
            element,
            [
              { transform: transformOf(tight) },
              { transform: transformOf(slot(depth)) },
            ],
            {
              duration: T.fanDuration,
              delay: T.fanAt,
              easing: "cubic-bezier(.3,1.25,.5,1)",
              fill: "forwards",
            },
          );
          if (depth > 0)
            run(
              dimRefs.current[depth],
              [
                { opacity: 0 },
                { opacity: dim[Math.min(depth, dim.length - 1)] },
              ],
              {
                duration: T.fanDuration,
                delay: T.fanAt,
                easing: "ease-out",
              },
            );
        });
        run(
          headerRef.current,
          [
            { opacity: 0, transform: "translateY(-8px)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: T.topDuration,
            delay: T.topAt,
            easing: "ease-out",
          },
        );
        buttons.forEach((button, index) =>
          run(
            button,
            [
              { opacity: 0, transform: "translateY(16px)" },
              { opacity: 1, transform: "none" },
            ],
            {
              duration: T.buttonsDuration,
              delay: T.buttonsAt + index * T.buttonsStagger,
              easing: "cubic-bezier(.2,.8,.2,1)",
            },
          ),
        );
      }
      void Promise.all(animations.map((animation) => animation.finished)).then(
        end,
        () => {},
      );
    };
    window.addEventListener("keydown", end, true);
    window.addEventListener("pointerdown", end, true);
    queueMicrotask(start);
    return () => {
      ended = true;
      window.removeEventListener("keydown", end, true);
      window.removeEventListener("pointerdown", end, true);
      animations.forEach((animation) => animation.cancel());
    };
  }, [controlsRef, dim, headerRef, ids, reduced, stack, stackRef]);

  if (reduced) return null;
  return (
    <div aria-hidden className="qd-table" data-quick-deck-opening>
      <div ref={pileRef} className="qd-pile">
        {ids.map((id, depth) => (
          <div
            key={id}
            ref={(element) => {
              cardRefs.current[depth] = element;
            }}
            className="qd-card"
            style={{ zIndex: ids.length - depth }}
          >
            <div className="qd-side">
              {renderFront(id)}
              <div
                ref={(element) => {
                  dimRefs.current[depth] = element;
                }}
                className="qc-dimmer"
                style={{ opacity: 0 }}
              />
            </div>
            <div className="qd-side qd-backside">
              <QuickCardBack />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
