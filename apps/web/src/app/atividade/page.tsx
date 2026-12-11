import { redirect } from "next/navigation";
import { NotificationsScreen } from "@/components/notifications/notification-center";

export default async function NotificationsPage({ searchParams }: {
  searchParams: Promise<{ aba?: string | string[] }>;
}) {
  const { aba } = await searchParams;
  if (aba === "amigos") redirect("/inicio?ver=amigos");
  return <NotificationsScreen />;
}
