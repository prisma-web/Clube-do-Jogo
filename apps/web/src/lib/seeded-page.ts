const SEEDED_PATHS: readonly string[] = ["/inicio", "/jogos"];

export function isSeededPath(pathname: string): boolean {
  return SEEDED_PATHS.includes(pathname);
}

export function seedMismatch(search: string, gameView: string | null): boolean {
  return gameView === "list" || /[?&](?:ver|em|q|console|genero|ano|ordem)=/.test(search);
}

export const seededPageBootScript = `if((${seedMismatch})(location.search,localStorage.getItem("clube-do-jogo:explorar-view")))document.documentElement.dataset.bootWait="1"`;
