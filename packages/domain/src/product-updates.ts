export interface ProductUpdateImage {
  src: string;
  alt: string;
  position?: "top" | "center" | "bottom";
}
export type ProductUpdateArtwork = "overview" | "performance";
export interface ProductUpdateStep {
  eyebrow: string;
  title: string;
  body: string;
  highlights?: string[];
  image?: ProductUpdateImage;
  artwork?: ProductUpdateArtwork;
}
export interface ProductUpdate {
  id: string;
  version: string;
  title: string;
  steps: ProductUpdateStep[];
}
export const PRODUCT_UPDATE_EVENT = "clube-do-jogo:open-product-update";
export function productUpdateStorageKey(updateId: string) {
  return `clube-do-jogo:product-update:${updateId}:completed`;
}
export const currentProductUpdate: ProductUpdate = {
  id: "v2.0",
  version: "V2.0",
  title: "Seus clubes, seu diário, seu perfil.",
  steps: [
    {
      eyebrow: "CLUBES",
      title: "Um espaço para cada grupo",
      body: "Participe de quantos clubes quiser. Cada um tem seus membros, convites, encontros, conversa, votação e o jogo da vez.",
      highlights: [
        "Sair de um clube não apaga nada do seu diário.",
        "O que acontece no clube fica entre os membros.",
      ],
    },
    {
      eyebrow: "DIÁRIO",
      title: "Tudo o que você joga, num lugar só",
      body: "Backlog, jogando, finalizados, favoritos, notas e anotações são da sua conta, não do clube. Cada registro tem a própria privacidade: público, só seguidores ou só você.",
    },
    {
      eyebrow: "PERFIL",
      title: "Um perfil para mostrar",
      body: "Monte a vitrine com as capas que quiser, escolha seus favoritos e siga outras pessoas. Use \"Ver como os outros veem\" para conferir o que aparece para cada público.",
    },
    {
      eyebrow: "EXPLORAR",
      title: "Catálogo próprio",
      body: "Milhares de jogos com capa, sinopse e plataformas. Não achou um jogo? Peça pelo Explorar, ou crie um jogo só do seu clube direto na votação.",
    },
  ],
};
