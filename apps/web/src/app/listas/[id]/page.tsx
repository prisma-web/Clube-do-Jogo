"use client";

import { useParams } from "next/navigation";
import { ListScreen } from "@/components/diary/list-screen";

export default function ListPage() {
  const params = useParams<{ id: string }>();
  return <ListScreen listId={params.id} />;
}
