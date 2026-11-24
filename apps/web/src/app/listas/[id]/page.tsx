"use client";

import { useParams } from "next/navigation";
import { ListScreen } from "@/components/diary/list-screen";

// Lista de jogos (ranqueada ou não). O endereço é compartilhável quando a lista é pública.
export default function ListPage() {
  const params = useParams<{ id: string }>();
  return <ListScreen listId={params.id} />;
}
