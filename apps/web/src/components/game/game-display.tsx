"use client";

import { Check, LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { useGameView, type GameView } from "@/hooks/use-game-view";

const views: ReadonlyArray<{ value: GameView; label: string; Icon: typeof List }> = [
  { value: "grid", label: "Grade", Icon: LayoutGrid },
  { value: "list", label: "Lista", Icon: List },
];

export function GameViewSwitch() {
  const [view, setView] = useGameView();
  return (
    <Segmented
      label="Ver como"
      value={view}
      onChange={setView}
      className="flex w-full"
      options={views.map(({ value, label, Icon }) => ({
        value,
        label: (
          <>
            <Icon aria-hidden className="size-4" />
            {label}
          </>
        ),
      }))}
    />
  );
}

function Choice({ selected, onSelect, icon, children }: { selected: boolean; onSelect: () => void; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <MenuItem onSelect={onSelect} icon={selected ? <Check className="text-accent-text" /> : icon} className={selected ? "font-semibold" : undefined}>
      {children}
      {selected && <span className="sr-only"> (atual)</span>}
    </MenuItem>
  );
}

export function GameDisplayMenu<S extends string = string>({
  sort,
  className,
}: {
  sort?: { value: S; options: ReadonlyArray<readonly [S, string]>; onChange: (value: S) => void };
  className?: string;
}) {
  const [view, setView] = useGameView();
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label={sort ? "Ordem e exibição" : "Exibição"} className={className}>
          <SlidersHorizontal />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Ver como</MenuLabel>
        {views.map(({ value, label, Icon }) => (
          <Choice key={value} selected={value === view} onSelect={() => setView(value)} icon={<Icon />}>
            {label}
          </Choice>
        ))}
        {sort && (
          <>
            <MenuSeparator />
            <MenuLabel>Ordenar por</MenuLabel>
            {sort.options.map(([value, label]) => (
              <Choice key={value} selected={value === sort.value} onSelect={() => sort.onChange(value)}>
                {label}
              </Choice>
            ))}
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
