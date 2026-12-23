import { preload } from "react-dom";
import { gameScene, homeHighlight } from "@clube-do-jogo/domain";
import { HomeScreen } from "@/components/home/home-screen";
import { DESKTOP_QUERY } from "@/lib/desktop-query";
import { readHomeSeed } from "@/lib/page-seed";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("inicio", "/inicio", "Início");

export const revalidate = 3600;

export default async function InicioPage() {
  const seed = await readHomeSeed();
  const game = seed && homeHighlight(seed).game;
  const scene = game && gameScene(game);
  if (scene) preload(scene, { as: "image", media: DESKTOP_QUERY, fetchPriority: "high" });
  return <HomeScreen seed={seed} />;
}
