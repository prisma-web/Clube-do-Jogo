import { redirect } from "next/navigation";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { Page, PageHeader } from "@/components/ui/page";

export default async function NotificationsPage({ searchParams }: {
  searchParams: Promise<{ aba?: string | string[] }>;
}) {
  const { aba } = await searchParams;
  if (aba === "amigos") redirect("/inicio?ver=amigos");
  return (
    <Page>
      <PageHeader title="Notificações" back="/inicio" backLabel="Início" />
      <NotificationCenter />
    </Page>
  );
}
