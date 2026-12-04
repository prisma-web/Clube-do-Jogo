"use client";

import { useEffect, useState } from "react";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";

export function useSearchText() {
  const linked = useUrlParams().get("q") || "";
  const [typed, setTyped] = useState<string | null>(null);
  const [seen, setSeen] = useState(linked);
  const settled = useDebouncedValue((typed ?? linked).trim(), 350);
  const search = typed === null ? linked.trim() : settled;
  if (linked !== seen) {
    setSeen(linked);
    if (linked !== search) setTyped(null);
  }
  useEffect(() => {
    if (typed !== null) replaceUrlParams({ q: search || null });
  }, [search, typed]);
  return { text: typed ?? linked, setText: setTyped, search };
}
