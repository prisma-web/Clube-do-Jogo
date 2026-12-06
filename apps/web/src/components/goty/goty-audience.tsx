"use client";

import { gotyAudienceLabels, type GotyAudience } from "@clube-do-jogo/domain";
import { Segmented } from "@/components/ui/segmented";

export function GotyAudienceFilter({
  audiences,
  value,
  onChange,
}: {
  audiences: readonly GotyAudience[];
  value: GotyAudience;
  onChange: (value: GotyAudience) => void;
}) {
  if (audiences.length < 2) return null;
  return (
    <Segmented
      label="De quem são os palpites e as escolhas"
      value={value}
      onChange={onChange}
      className="flex w-full sm:w-80"
      options={audiences.map((audience) => ({ value: audience, label: gotyAudienceLabels[audience] }))}
    />
  );
}
