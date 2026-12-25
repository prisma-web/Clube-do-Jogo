"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListRow, ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";

export function SortSheetButton<S extends string>({
  value,
  options,
  labels,
  hints,
  title,
  footnote,
  onChange,
  variant = "gray",
}: {
  value: S;
  options: readonly S[];
  labels: Readonly<Record<S, string>>;
  hints?: Readonly<Partial<Record<S, string>>>;
  title: string;
  footnote?: string;
  onChange: (value: S) => void;
  variant?: "gray" | "filled";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {labels[value]}
        <ChevronDown aria-hidden />
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={title}>
        <div className="space-y-3">
          <ListSection>
            {options.map((option) => (
              <ListRow
                key={option}
                title={labels[option]}
                subtitle={hints?.[option]}
                selected={option === value}
                trailing={option === value ? <Check aria-hidden className="size-5 text-accent-text" /> : undefined}
                onClick={() => {
                  setOpen(false);
                  if (option !== value) onChange(option);
                }}
              />
            ))}
          </ListSection>
          {footnote && <p className="px-4 text-footnote text-label-2">{footnote}</p>}
        </div>
      </Sheet>
    </>
  );
}
