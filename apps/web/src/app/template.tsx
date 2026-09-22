import { PageTransition } from "@/components/page-transition";

export default function Template({ children }: { children: React.ReactNode }) {
  if (
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_CATALOG_MVP === "true"
  )
    return children;
  return <PageTransition>{children}</PageTransition>;
}
