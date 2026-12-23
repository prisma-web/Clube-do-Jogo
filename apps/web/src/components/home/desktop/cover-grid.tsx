"use client";

import dynamic from "next/dynamic";
import { DESKTOP_QUERY } from "@/hooks/use-desktop";
import { keepLoading } from "@/lib/keep-loading";
import { CoverGridSkeleton } from "./cover-grid-skeleton";

const loadCoverGrid = keepLoading(() => import("./cover-tile").then((module) => module.CoverGrid));

if (typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches) void loadCoverGrid();

export const CoverGrid = dynamic(loadCoverGrid, { ssr: false, loading: () => <CoverGridSkeleton /> });
