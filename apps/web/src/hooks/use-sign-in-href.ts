import { usePathname } from "next/navigation";
import { signInHref } from "@/lib/redirects";

export function useSignInHref() {
  return signInHref(usePathname());
}
