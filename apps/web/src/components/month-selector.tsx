"use client";

import { Check, ChevronsUpDown, History } from "lucide-react";
import { useApp } from "./app-provider";
import { cn, formatCycle } from "@/lib/utils";
import { useClub } from "./club-provider";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "./ui/menu";

/** Seletor de ciclo: o ciclo aberto e os encerrados (que ficam disponíveis para consulta). */
export function MonthSelector() {
  const { club } = useClub();
  const { selectedMonth, availableMonths, setSelectedMonth, isHistorical, activeCycle, cycles, authLoading } =
    useApp();
  const timezone = club?.timezone || "America/Fortaleza";
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Ciclo: ${formatCycle(cycles, selectedMonth)}${isHistorical ? " (encerrado)" : ""}`}
        // Enquanto os ciclos do clube carregam, o botão guarda o lugar sem mostrar um mês provisório.
        disabled={authLoading}
        className={cn(
          "inline-flex h-10 max-w-full items-center gap-1.5 whitespace-nowrap rounded-button bg-fill-3 pl-3.5 pr-2.5 text-subhead text-label outline-none transition-colors hover:bg-fill-2 data-[state=open]:bg-fill-2 coarse:h-11",
          authLoading && "invisible",
        )}
      >
        {isHistorical && <History aria-hidden className="size-4 shrink-0 text-label-2" />}
        <span className="truncate">{formatCycle(cycles, selectedMonth)}</span>
        <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-label-3" />
      </MenuTrigger>
      <MenuContent className="w-72">
        <MenuLabel>Ciclos do clube</MenuLabel>
        <div className="max-h-[50dvh] overflow-y-auto">
          {availableMonths.map((month) => (
            <MenuItem
              key={month}
              onSelect={() => setSelectedMonth(month)}
              icon={month === selectedMonth ? <Check className="text-accent-text" /> : undefined}
            >
              {formatCycle(cycles, month)}
              {month === activeCycle?.month && <span className="ml-2 text-footnote text-label-2">aberto</span>}
            </MenuItem>
          ))}
        </div>
        <p className="px-3 pb-2 pt-2 text-footnote text-label-2 hairline-t">
          {isHistorical
            ? "Este ciclo está encerrado e permanece disponível para consulta."
            : `A votação escolhe o próximo jogo.${activeCycle?.ends_at ? ` Encerramento previsto: ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(activeCycle.ends_at))} (${timezone}).` : ""}`}
        </p>
      </MenuContent>
    </Menu>
  );
}
