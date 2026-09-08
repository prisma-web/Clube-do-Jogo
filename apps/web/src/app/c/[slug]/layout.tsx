"use client";
import { useClub } from "@/components/club-provider";
import Link from "@/components/app-link";
export default function ClubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { club, loading,error,refresh } = useClub();
  if (loading) return <p role="status">Abrindo clube…</p>;
  if(error)return <div role="alert"><p>{error}</p><button onClick={refresh} className="mt-3 rounded border border-white/20 px-4 py-3">Tentar novamente</button></div>;
  if (!club)
    return (
      <div>
        <h1 className="text-xl font-bold">Clube indisponível</h1>
        <p className="my-3">
          Verifique seu convite ou escolha um dos seus clubes.
        </p>
        <Link href="/clubes">Ver meus clubes</Link>
      </div>
    );
  return children;
}
