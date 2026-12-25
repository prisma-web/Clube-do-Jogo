import { LinkSeed } from "@/components/link-target";
import { canonicalLinkPage } from "@/lib/links";

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <LinkSeed kind="perfil" segment={id} target={await canonicalLinkPage("perfil", id)}>
      {children}
    </LinkSeed>
  );
}
