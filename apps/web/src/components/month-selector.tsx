"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { CalendarDays, Check, ChevronDown, History } from "lucide-react";
import { useApp } from "./app-provider";
import { formatCycle } from "@/lib/utils";
import { useClub } from "./club-provider";

export function MonthSelector() {
  const { club } = useClub();
  const {
    selectedMonth,
    availableMonths,
    setSelectedMonth,
    isHistorical,
    activeCycle,
    cycles,
  } = useApp();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="month-selector-trigger inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 outline-none transition hover:bg-white/10 data-[state=open]:bg-white/10">
        <CalendarDays className="size-3.5 text-violet-400" />
        <span className="truncate">{formatCycle(cycles, selectedMonth)}</span>
        {isHistorical && <History className="size-3 text-amber-400" />}
        <ChevronDown className="size-3.5 text-zinc-500" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="month-popup app-popup animated-popup z-[100] min-w-56 rounded-2xl border border-white/10 bg-zinc-900 p-1.5 shadow-2xl outline-none"
        >
          <div className="px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500">
            Ciclos do clube
          </div>
          {availableMonths.map((month) => (
            <DropdownMenu.Item
              key={month}
              data-selected={month === selectedMonth}
              onSelect={() => setSelectedMonth(month)}
              className="month-popup-item flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-sm text-zinc-300 outline-none transition data-[highlighted]:bg-white/8 data-[highlighted]:text-white"
            >
              <span>{formatCycle(cycles, month)}</span>
              {month === selectedMonth ? (
                <Check className="size-4 text-violet-400" />
              ) : month !== activeCycle?.month ? (
                <History className="size-3.5 text-zinc-600" />
              ) : null}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-white/8" />
          <div className="px-3 py-2 text-[11px] leading-relaxed text-zinc-500">
            {isHistorical
              ? "Este ciclo está encerrado e permanece disponível para consulta."
              : `A votação escolhe o próximo jogo.${activeCycle?.ends_at ? ` Encerramento previsto: ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: club?.timezone || "America/Fortaleza" }).format(new Date(activeCycle.ends_at))} (${club?.timezone || "America/Fortaleza"}).` : ""}`}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
