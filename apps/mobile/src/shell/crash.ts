export type GlobalHandler = (error: unknown, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler: () => GlobalHandler;
  setGlobalHandler: (handler: GlobalHandler) => void;
}

export function createGlobalHandler(previous: GlobalHandler, { dev, log }: { dev: boolean; log: (...args: unknown[]) => void }): GlobalHandler {
  return (error, isFatal) => {
    log(isFatal ? '[fatal]' : '[error]', error);
    if (dev) previous(error, isFatal);
  };
}

let installed = false;

export function installGlobalHandler() {
  const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (installed || !utils) return;
  installed = true;
  utils.setGlobalHandler(createGlobalHandler(utils.getGlobalHandler(), { dev: __DEV__, log: console.error }));
}
