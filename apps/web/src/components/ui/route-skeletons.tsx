import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const widths = {
  sm: "max-w-xl",
  md: "max-w-2xl",
  lg: "max-w-5xl",
} as const;

type Width = keyof typeof widths;

function Frame({
  label,
  width = "md",
  className,
  children,
}: {
  label: string;
  width?: Width;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div aria-busy="true" aria-label={label} className={cn("mx-auto w-full space-y-6", widths[width], className)}>
      {children}
    </div>
  );
}

function Heading({ title, subtitle }: { title?: string; subtitle?: boolean }) {
  if (!title)
    return (
      <div className="min-h-9">
        <Skeleton className="h-8 w-1/2" />
      </div>
    );
  return (
    <header className="min-w-0">
      <h1 className="font-display text-label max-[900px]:sr-only min-[900px]:text-large-title">{title}</h1>
      {subtitle && <Skeleton className="mt-2 h-4 w-40 max-[900px]:hidden" />}
    </header>
  );
}

function Row({ lead = "size-12" }: { lead?: string }) {
  return (
    <div className="flex h-16 items-center gap-3 px-4">
      <Skeleton className={lead} />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </div>
  );
}

export function ClubSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto min-h-[70svh] w-full max-w-2xl space-y-6" aria-label="Abrindo clube">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-64 w-full rounded-card" />
      <Skeleton className="h-11 w-full rounded-button" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}

export function ClubHomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando o clube" className="mx-auto w-full max-w-5xl space-y-4 min-[900px]:space-y-5">
      <div className="hidden items-center gap-3.5 min-[900px]:flex">
        <Skeleton className="size-16 rounded-card" />
        <Skeleton className="h-8 w-56" />
      </div>
      <Skeleton className="h-11 w-full rounded-button sm:max-w-md" />
      <Skeleton className="h-64 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}

export function ListPageSkeleton({
  label,
  title,
  width = "md",
  rows = 5,
}: {
  label: string;
  title?: string;
  width?: Width;
  rows?: number;
}) {
  return (
    <Frame label={label} width={width}>
      <Heading title={title} subtitle />
      <div className="card divide-y divide-separator overflow-hidden">
        {Array.from({ length: rows }, (_, index) => (
          <Row key={index} />
        ))}
      </div>
    </Frame>
  );
}

export function PeoplePageSkeleton({ label, title }: { label: string; title: string }) {
  return (
    <Frame label={label} width="sm">
      <Heading title={title} subtitle />
      <div className="card divide-y divide-separator overflow-hidden">
        {Array.from({ length: 5 }, (_, index) => (
          <Row key={index} lead="size-10 rounded-full" />
        ))}
      </div>
    </Frame>
  );
}

export function CardGridPageSkeleton({ label, title }: { label: string; title: string }) {
  return (
    <Frame label={label} width="lg">
      <Heading title={title} subtitle />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[900px]:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="card p-3">
            <Skeleton className="aspect-[5/3] w-full" />
            <Skeleton className="mt-3 h-[1.375rem] w-3/5" />
            <Skeleton className="mt-1 h-4 w-2/5" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function LogsPageSkeleton({ label, title }: { label: string; title: string }) {
  return (
    <Frame label={label} width="md">
      <Heading title={title} subtitle />
      <div className="card divide-y divide-separator overflow-hidden">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center gap-3 px-4 py-2">
            <Skeleton className="aspect-[3/4] w-11 rounded-[8px]" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function FormPageSkeleton({
  label,
  title,
  width = "sm",
  sections = 2,
}: {
  label: string;
  title?: string;
  width?: Width;
  sections?: number;
}) {
  return (
    <Frame label={label} width={width}>
      <Heading title={title} subtitle />
      {Array.from({ length: sections }, (_, section) => (
        <div key={section}>
          <Skeleton className="mb-2 ml-4 h-4 w-28" />
          <div className="card divide-y divide-separator overflow-hidden">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="flex h-12 items-center justify-between gap-3 px-4">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-6 w-16" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </Frame>
  );
}

export function ConversationPageSkeleton({ label, title }: { label: string; title?: string }) {
  return (
    <Frame label={label}>
      <Heading title={title} />
      <div className="space-y-4">
        {["w-2/3", "w-1/2", "w-3/5 ml-auto", "w-2/5"].map((width, index) => (
          <div key={index} className="flex items-start gap-2">
            {!width.includes("ml-auto") && <Skeleton className="size-8 rounded-full" />}
            <Skeleton className={cn("h-11 rounded-card", width)} />
          </div>
        ))}
      </div>
      <Skeleton className="h-11 w-full rounded-button" />
    </Frame>
  );
}

export function DetailPageSkeleton({
  label,
  title,
  width = "md",
}: {
  label: string;
  title?: string;
  width?: Width;
}) {
  return (
    <Frame label={label} width={width}>
      <Heading title={title} subtitle={Boolean(title)} />
      <Skeleton className="h-40 w-full rounded-card" />
      <Skeleton className="h-11 w-full rounded-button" />
      <Skeleton className="h-28 w-full rounded-card" />
    </Frame>
  );
}

export function ListDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando a lista" className="mx-auto w-full max-w-3xl space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-3/5" />
        <Skeleton className="h-4 w-2/5" />
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="aspect-[3/4] w-full" />
        ))}
      </div>
    </div>
  );
}

export function NotesPageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando as anotações" className="mx-auto w-full max-w-[720px] space-y-6">
      <Skeleton className="h-8 w-1/2" />
      <div className="space-y-2.5">
        <Skeleton className="mb-3 ml-1 h-4 w-28" />
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-44 w-full rounded-card" />
        <Skeleton className="h-24 w-full rounded-card" />
      </div>
    </div>
  );
}

export function ProfileHeaderSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando o perfil" className="mx-auto w-full max-w-3xl space-y-6">
      <div className="flex flex-col items-center">
        <Skeleton className="-mx-4 -mt-[calc(0.75rem+var(--page-header-safe,0px))] h-[clamp(9rem,calc(22*var(--svh)),13rem)] w-[calc(100%+2rem)] rounded-none sm:-mx-8 sm:h-56 sm:w-[calc(100%+4rem)] min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64 min-[900px]:w-full min-[900px]:rounded-t-card" />
        <Skeleton className="-mt-11 size-[5.5rem] rounded-full ring-4 ring-[var(--bg)] sm:-mt-14 sm:size-28" />
        <Skeleton className="mt-3 h-7 w-44 sm:h-8 sm:w-52" />
        <Skeleton className="mt-2 h-4 w-56 max-w-full" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="aspect-[3/4] w-full" />
        ))}
      </div>
    </div>
  );
}

export function RetrospectiveSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando a retrospectiva" className="mx-auto max-w-6xl space-y-5">
      <Skeleton className="h-24 w-full rounded-card" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-14" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Skeleton className="h-[26rem] w-full rounded-card" />
        <Skeleton className="h-[26rem] w-full rounded-card" />
      </div>
    </div>
  );
}

export function GotySkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando o GOTY" className="mx-auto w-full max-w-5xl space-y-4">
      <Skeleton className="h-11 w-24 rounded-button" />
      <Skeleton className="h-[27rem] rounded-[calc(var(--r-card)+6px)]" />
    </div>
  );
}

export function InviteSkeleton() {
  return (
    <main
      aria-busy="true"
      aria-label="Carregando o convite"
      className="relative isolate flex min-h-svh flex-col items-center justify-center overflow-hidden bg-bg px-5 py-[max(2rem,env(safe-area-inset-top))] text-label"
    >
      <div className="w-full max-w-sm">
        <div className="card flex min-h-[26rem] flex-col items-center px-5 py-7">
          <Skeleton className="size-20 rounded-[30%]" />
          <Skeleton className="mt-5 h-4 w-44" />
          <Skeleton className="mt-2 h-8 w-56" />
          <Skeleton className="mt-4 h-8 w-40 rounded-button" />
          <Skeleton className="mt-5 h-5 w-48" />
          <Skeleton className="mt-2 h-4 w-28" />
        </div>
      </div>
    </main>
  );
}
