"use client";

import { Check, ChevronDown } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { FilterOption } from "@clube-do-jogo/domain/catalog-taxonomy";

export function FilterMenu<T extends string>({
  label,
  anyLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  anyLabel?: string;
  value: T | "";
  options: readonly FilterOption<T>[];
  onChange: (value: T | "") => void;
}) {
  const choices: readonly FilterOption<T | "">[] = anyLabel ? [{ value: "", label: anyLabel }, ...options] : options;
  const current = options.find((option) => option.value === value);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Chip selected={Boolean(anyLabel && current)} aria-label={current ? `${label}: ${current.label}` : label}>
          {current?.label ?? label}
          <ChevronDown aria-hidden />
        </Chip>
      </MenuTrigger>
      <MenuContent align="start" className="max-h-[min(22rem,var(--radix-dropdown-menu-content-available-height))]">
        {choices.map((option) => {
          const selected = option.value === value;
          return (
            <MenuItem
              key={option.value}
              onSelect={() => onChange(option.value)}
              icon={selected && <Check className="text-accent-text" />}
              className={selected ? "font-semibold" : undefined}
            >
              {option.label}
              {selected && <span className="sr-only"> (atual)</span>}
            </MenuItem>
          );
        })}
      </MenuContent>
    </Menu>
  );
}
