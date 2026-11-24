import type { Metadata } from "next";
import { GotyScreen } from "@/components/goty/goty-screen";

export const metadata: Metadata = { title: "GOTY" };

export default function ClubGotyPage() {
  return <GotyScreen />;
}
