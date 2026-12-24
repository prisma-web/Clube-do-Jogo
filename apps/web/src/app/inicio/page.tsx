import { gameScene, homeHighlight } from "@clube-do-jogo/domain";
import { DesktopScenePreload } from "@/components/home/desktop-scene-preload";
import { HomeScreen } from "@/components/home/home-screen";
import { readHomeSeed } from "@/lib/page-seed";
import { sitePageMetadata } from "@/lib/share-preview/pages";

export const generateMetadata = () => sitePageMetadata("inicio", "/inicio", "Início");

export const revalidate = 3600;

export default async function InicioPage() {
  const seed = await readHomeSeed();
  const game = seed && homeHighlight(seed).game;
  const scene = game && gameScene(game);
  return (
    <>
      {scene && <DesktopScenePreload scene={scene} />}
      <HomeScreen seed={seed} />
    </>
  );
}
