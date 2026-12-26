"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  defaultAnimateLayoutChanges,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  type AnimateLayoutChanges,
} from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { moveItem, sortLabels } from "@clube-do-jogo/domain";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { vibrate } from "./hold-press";

export interface SortableMove {
  id: string;
  from: number;
  to: number;
}

export interface SortableHandle {
  attach: (element: HTMLElement | null) => void;
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

interface Sorting {
  step: (id: string, direction: -1 | 1) => boolean;
  focusId: string | null;
  focused: () => void;
  dragging: RefObject<boolean>;
  nearOnly: boolean;
}

const SortingContext = createContext<Sorting | null>(null);
const NEAR = 800;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const LIFTED: CSSProperties = {
  scale: "1.03",
  boxShadow: "0 10px 30px rgb(0 0 0 / 0.22), 0 2px 6px rgb(0 0 0 / 0.1)",
  background: "var(--bg-2)",
  borderRadius: "12px",
  zIndex: 20,
};
const animateLayoutChanges: AnimateLayoutChanges = (args) => defaultAnimateLayoutChanges({ ...args, wasDragging: true });

export function SortableList({
  items,
  onCommit,
  nameOf,
  className,
  nearOnly = false,
  children,
}: {
  items: readonly string[];
  onCommit: (next: string[], move: SortableMove) => void;
  nameOf: (id: string) => string;
  className?: string;
  nearOnly?: boolean;
  children: (id: string, index: number) => ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const lastOver = useRef<UniqueIdentifier | null>(null);
  const active = useRef(false);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!dragging) return;
    const keepEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", keepEscape, true);
    return () => window.removeEventListener("keydown", keepEscape, true);
  }, [dragging]);

  const commit = (from: number, to: number) => onCommit(moveItem(items, from, to), { id: items[from], from, to });
  const name = (id: UniqueIdentifier) => nameOf(String(id));
  const position = (id: UniqueIdentifier) => items.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      lastOver.current = active.id;
      return sortLabels.picked(name(active.id), position(active.id), items.length);
    },
    onDragOver: ({ active, over }) => {
      if (!over || over.id === lastOver.current) return undefined;
      lastOver.current = over.id;
      return sortLabels.over(name(active.id), position(over.id), items.length);
    },
    onDragEnd: ({ active, over }) => (over ? sortLabels.dropped(name(active.id), position(over.id), items.length) : undefined),
    onDragCancel: ({ active }) => sortLabels.cancelled(name(active.id)),
  };
  const step = (id: string, direction: -1 | 1) => {
    const from = items.indexOf(id);
    const to = from + direction;
    if (active.current) return false;
    if (from < 0 || to < 0 || to >= items.length) return true;
    setFocusId(id);
    commit(from, to);
    setMessage(sortLabels.moved(nameOf(id), to + 1, items.length));
    return true;
  };

  return (
    <DndContext
      sensors={sensors}
      modifiers={[restrictToVerticalAxis]}
      collisionDetection={closestCenter}
      accessibility={{ announcements, screenReaderInstructions: { draggable: sortLabels.instructions } }}
      onDragStart={() => {
        active.current = true;
        setDragging(true);
        vibrate(8);
      }}
      onDragOver={() => vibrate(4)}
      onDragCancel={() => {
        active.current = false;
        setDragging(false);
      }}
      onDragEnd={(event) => {
        active.current = false;
        setDragging(false);
        const { over } = event;
        const from = items.indexOf(String(event.active.id));
        const to = over ? items.indexOf(String(over.id)) : -1;
        if (from < 0 || to < 0 || from === to) return;
        commit(from, to);
        vibrate(6);
      }}
    >
      <SortableContext items={[...items]} strategy={verticalListSortingStrategy}>
        <SortingContext.Provider value={{ step, focusId, focused: () => setFocusId(null), dragging: active, nearOnly }}>
          <ol className={cn("relative", className, dragging ? "overflow-visible" : "overflow-hidden")}>
            {items.map((id, index) => children(id, index))}
          </ol>
        </SortingContext.Provider>
      </SortableContext>
      <p role="status" className="sr-only">
        {message}
      </p>
    </DndContext>
  );
}

interface SortableItemProps {
  id: string;
  className?: string;
  children: (handle: SortableHandle) => ReactNode;
}

export function SortableItem(props: SortableItemProps) {
  const { dragging, nearOnly } = useContext(SortingContext)!;
  const [near, setNear] = useState(!nearOnly);
  const [height, setHeight] = useState<number>();
  const watch = useCallback(
    (element: HTMLLIElement) => {
      if (!nearOnly) return;
      const { top, bottom } = element.getBoundingClientRect();
      setNear(bottom > -NEAR && top < window.innerHeight + NEAR);
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting && (dragging.current || element.contains(document.activeElement))) return;
          setHeight(entry.boundingClientRect.height);
          setNear(entry.isIntersecting);
        },
        { rootMargin: `${NEAR}px 0px` },
      );
      observer.observe(element);
      return () => observer.disconnect();
    },
    [dragging, nearOnly],
  );
  return near ? <SortableRow {...props} watch={watch} /> : <li ref={watch} className={cn("relative", props.className)} style={{ height }} />;
}

function SortableRow({ id, className, children, watch }: SortableItemProps & { watch: (element: HTMLLIElement) => (() => void) | undefined }) {
  const sorting = useContext(SortingContext)!;
  const reduced = prefersReducedMotion();
  const [handleNode, setHandleNode] = useState<HTMLElement | null>(null);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    animateLayoutChanges,
    attributes: { roleDescription: sortLabels.handle },
    transition: reduced ? null : { duration: 260, easing: EASE },
  });

  const { focusId, focused } = sorting;
  useLayoutEffect(() => {
    if (focusId !== id || !handleNode) return;
    handleNode.focus({ preventScroll: true });
    focused();
  }, [focusId, focused, handleNode, id]);

  const attachRow = useCallback(
    (element: HTMLLIElement) => {
      setNodeRef(element);
      const stop = watch(element);
      return () => {
        stop?.();
        setNodeRef(null);
      };
    },
    [setNodeRef, watch],
  );

  const lift = reduced ? "" : `, scale 160ms ${EASE}, box-shadow 160ms ${EASE}`;
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: transition ? `${transition}${lift}` : undefined,
    ...(isDragging && LIFTED),
  };
  return (
    <li ref={attachRow} style={style} className={cn("relative", className)}>
      {children({
        attach: (element) => {
          setHandleNode(element);
          setActivatorNodeRef(element);
        },
        attributes,
        listeners,
        onKeyDown: (event) => {
          if ((event.key === "ArrowUp" || event.key === "ArrowDown") && sorting.step(id, event.key === "ArrowUp" ? -1 : 1)) {
            event.preventDefault();
            return;
          }
          listeners?.onKeyDown?.(event);
        },
      })}
    </li>
  );
}

export function Grip({ label, handle: { attach, attributes, listeners, onKeyDown }, className }: { label: string; handle: SortableHandle; className?: string }) {
  return (
    <button
      type="button"
      ref={attach}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      aria-label={label}
      title={sortLabels.hint}
      data-base-ui-swipe-ignore=""
      data-no-tab-swipe=""
      className={cn(
        "flex h-11 w-10 shrink-0 cursor-grab touch-manipulation select-none items-center justify-center rounded-control text-label-3 [-webkit-touch-callout:none] hover:text-label-2 focus-visible:outline-offset-[-2px] active:cursor-grabbing",
        className,
      )}
    >
      <GripVertical aria-hidden className="size-[18px]" />
    </button>
  );
}
