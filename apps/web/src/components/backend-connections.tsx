import { cfBackend } from "@/lib/cf-backend";

export function BackendConnections() {
  if (!cfBackend) return null;
  const api = new URL(cfBackend.apiUrl).origin;
  return (
    <>
      <link rel="preconnect" href={api} crossOrigin="use-credentials" />
      <link rel="preconnect" href={api} crossOrigin="anonymous" />
      <link rel="preconnect" href={new URL(cfBackend.dataApiUrl).origin} crossOrigin="anonymous" />
    </>
  );
}
