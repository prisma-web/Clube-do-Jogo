const RETRY_MS = 4_000;

const isNetworkFailure = (error: unknown) => error instanceof Error && error.name === "ChunkLoadError";

export function keepLoading<Module>(load: () => Promise<Module>, wait = RETRY_MS): () => Promise<Module> {
  const attempt = (): Promise<Module> =>
    load().catch(async (error: unknown) => {
      if (!isNetworkFailure(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
      return attempt();
    });
  return attempt;
}
