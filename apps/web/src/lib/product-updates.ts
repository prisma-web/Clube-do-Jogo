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
  id: "v2.0-beta",
  version: "V2.0 BETA",
  title: "Sua biblioteca. Seus clubes.",
  steps: [
    {
      eyebrow: "VÁRIOS CLUBES",
      title: "Um espaço para cada grupo",
      body: "Crie clubes, compartilhe convites e alterne entre grupos. Cada clube tem seus próprios membros, ciclos, votos e conversas.",
      artwork: "overview",
    },
    {
      eyebrow: "MEUS JOGOS",
      title: "Sua biblioteca acompanha você",
      body: "Backlog, favoritos, progresso e anotações são da sua conta, não do clube. A biblioteca é privada por padrão; você pode escolher compartilhá-la com colegas dos seus clubes nas preferências.",
      highlights: [
        "Votar não adiciona um jogo ao backlog.",
        "Sair de um clube não apaga seus jogos.",
        "Meus Jogos funciona mesmo sem participar de um clube.",
      ],
    },
    {
      eyebrow: "SEU CLUBE",
      title: "Ciclos e configurações próprios",
      body: "Administradores escolhem a duração e o fuso dos próximos ciclos, ajustam o limite de indicações dentro do plano e gerenciam convites e membros. Ações administrativas ficam registradas.",
    },
    {
      eyebrow: "CATÁLOGO PRÓPRIO",
      title: "Pesquisado, revisado e em evolução",
      body: "O catálogo está sendo construído com pesquisa e revisão independentes. Alguns jogos ainda não têm capa, duração ou nota; campos desconhecidos não são inventados. Jogos da lista aprovada podem receber prioridade quando solicitados.",
    },
    {
      eyebrow: "PRESENTES PARA O GRUPO",
      title: "Temas e premium pertencem ao clube",
      body: "A Loja de temas oferece a proposta de temas por R$ 3 para o clube inteiro. O premium amplia os limites durante o período adquirido. As compras reais continuam desativadas até a homologação e configuração comercial.",
    },
  ],
};
