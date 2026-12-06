import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GotyScreen } from "@/components/goty/goty-screen";

export const metadata: Metadata = { title: "GOTY 2026" };

export default async function Goty2026Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if ((await searchParams).tab === "seu-goty") redirect("/goty-2026?aba=seu-goty");
  return <GotyScreen />;
}
