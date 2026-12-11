"use client";

import { useParams } from "next/navigation";
import { parseRetrospectiveYear } from "@clube-do-jogo/domain";
import { RetrospectiveExperience } from "@/components/retrospective/retrospective-experience";

export default function ClubRetrospectiveLoading() {
  const year = parseRetrospectiveYear(useParams<{ year: string }>().year);
  return <RetrospectiveExperience key={year} initialYear={year} />;
}
