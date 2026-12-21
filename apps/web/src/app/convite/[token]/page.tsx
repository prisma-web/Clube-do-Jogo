import InvitePage from "@/components/club/invite-page";
import { inviteMetadata } from "@/lib/share-preview/pages";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  return inviteMetadata((await params).token);
}

export default function Page() {
  return <InvitePage />;
}
