const PRIVATE_SUFFIXES = [".localhost", ".local", ".internal"];

export function isPublicHttpsUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const host = url.hostname.replace(/\.+$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  if (host.startsWith("[") || /^[\d.]+$/.test(host) || !host.includes(".")) return false;
  return !PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
