import Link from "next/link";
import { ChevronRight, Repeat } from "lucide-react";
import {
  BRAND_BUBBLE,
  BRAND_BUTTON_PULSE,
  BRAND_BUTTONS,
  BRAND_INK,
  BRAND_SHAPE,
  BRAND_SHAPE_SMALL,
  BRAND_SINK,
  BRAND_SLOT_COLORS,
  DEFAULT_THEME,
  THEME_PRICE,
  formatCents,
  themes,
} from "@clube-do-jogo/domain";
import { CARD_BACK_ART } from "@/components/quick-card/card-back-art";
import { BrandMark } from "@/components/ui/auth-frame";
import { CREATE_CLUB_PATH, JOIN_CLUB_PATH } from "@/lib/club-flows";
import { ANDROID_APK_PATH, appBannerScript, appChannels, LANDING_HEADLINE, testflightUrl } from "@/lib/landing";
import { signInHref } from "@/lib/redirects";
import { getServerSiteUrl } from "@/lib/site-url";
import { cn } from "@/lib/utils";
import { AppBannerClose } from "./app-banner";
import { HeroTalk } from "./hero-talk";
import { InviteMessage } from "./invite-message";
import { landingFonts } from "./landing-fonts";
import { LandingCta } from "./landing-cta";
import {
  band,
  chat,
  covers,
  diary,
  faq,
  favorites,
  INVITE_MESSAGE,
  picks,
  profileStats,
  progress,
  shelf,
  trackA,
  trackB,
  yearStats,
  type TrackBubble,
} from "./landing-data";
import { MemberRedirect } from "./member-redirect";
import "@/styles/landing.css";

const [violet, teal, coral, amber] = BRAND_SLOT_COLORS;

const palette = {
  "--lp-ink": BRAND_INK,
  "--lp-violet": violet,
  "--lp-teal": teal,
  "--lp-coral": coral,
  "--lp-amber": amber,
  "--lp-ring-reach": `${BRAND_BUTTON_PULSE.reachPx}px`,
  "--lp-ring-width": `${BRAND_BUTTON_PULSE.width}px`,
  "--lp-ring-alpha": String(BRAND_BUTTON_PULSE.alpha),
  "--lp-ring-echo-delay": `${BRAND_BUTTON_PULSE.echoDelayMs}ms`,
  "--lp-sink-scale": String(1 - BRAND_SINK.shrink),
  "--lp-sink-light": String(1 - BRAND_SINK.shade),
} as React.CSSProperties;

const createHref = signInHref(CREATE_CLUB_PATH);
const joinHref = signInHref(JOIN_CLUB_PATH);
const diaryHref = signInHref("/diario");
const themePrice = formatCents(THEME_PRICE.priceCents);
const iphoneUrl = testflightUrl(process.env.NEXT_PUBLIC_TESTFLIGHT_URL);
const channels = appChannels(Boolean(iphoneUrl));

function siteHost() {
  try {
    return new URL(getServerSiteUrl()).host;
  } catch {
    return "clubedojogo.prismasoft.net";
  }
}

function Bubble({ size, fill, dots, className, style }: { size: number; fill: string; dots?: string; className?: string; style?: React.CSSProperties }) {
  return (
    <svg aria-hidden viewBox="-232 -232 464 464" width={size} height={size} className={cn("lp-deco", className)} style={style}>
      <path d={BRAND_BUBBLE} fill={fill} />
      {dots &&
        BRAND_BUTTONS.map((button) => (
          <circle key={button.color} cx={button.x * BRAND_SHAPE.offset} cy={button.y * BRAND_SHAPE.offset} r={BRAND_SHAPE.radius} fill={dots} />
        ))}
    </svg>
  );
}

function Pad({ size, colors, className, style }: { size: number; colors: readonly [string, string]; className?: string; style?: React.CSSProperties }) {
  return (
    <svg aria-hidden viewBox="-140 -140 280 280" width={size} height={size} className={cn("lp-deco", className)} style={style}>
      {BRAND_BUTTONS.map((button, index) => (
        <circle key={button.color} cx={button.x * BRAND_SHAPE_SMALL.offset} cy={button.y * BRAND_SHAPE_SMALL.offset} r={BRAND_SHAPE_SMALL.radius} fill={colors[index % 2]} />
      ))}
    </svg>
  );
}

function AppBanner() {
  return (
    <div className="lp-banner" role="region" aria-label="App para Android">
      <AppBannerClose />
      <span className="lp-banner-icon" aria-hidden>
        <BrandMark className="size-[30px]" />
      </span>
      <span className="min-w-0 flex-1">
        <strong>Clube do Jogo</strong>
        <br />
        <span className="text-[#5b5470]">App grátis para Android</span>
      </span>
      <a href={ANDROID_APK_PATH} className="lp-banner-get">
        Baixar
      </a>
    </div>
  );
}

function Header() {
  return (
    <header className="lp-header">
      <div className="lp-wrap lp-header-row">
        <a href="#topo" className="lp-brand">
          <BrandMark className="size-[38px]" />
          Clube do Jogo
        </a>
        <nav aria-label="Seções" className="lp-nav">
          <a href="#como">Como funciona</a>
          <a href="#apps">Apps</a>
          <a href="#temas">Preço</a>
          <a href="#perguntas">Perguntas</a>
        </nav>
        <div className="lp-header-acts">
          <Link href="/entrar" className="lp-quiet">
            Entrar
          </Link>
          <Link href={createHref} className="lp-press lp-press-amber">
            Criar clube
          </Link>
        </div>
      </div>
    </header>
  );
}

function HeroPhone() {
  return (
    <div className="lp-phone">
      <div className="flex items-center justify-between">
        <strong className="text-[17px]">Noite de Sexta ⌄</strong>
        <span className="grid size-[30px] place-items-center rounded-full bg-(--lp-violet) font-bold text-(--lp-ink)">B</span>
      </div>
      <div className="font-semibold text-(--lp-muted)">Jogo do mês · dezembro</div>
      <div className="flex h-[168px] items-end rounded-[18px] p-3.5" style={{ background: covers.ow }}>
        <span className="lp-display text-[22px] font-bold text-white">Outer Wilds</span>
      </div>
      <div className="lp-tile flex flex-col gap-2">
        <div className="flex justify-between">
          <span>4 de 6 já começaram</span>
          <span className="font-bold text-(--lp-teal)">67%</span>
        </div>
        <span className="lp-bar">
          <span className="w-[67%] bg-(--lp-teal)" />
        </span>
        <div className="flex gap-1">
          {BRAND_SLOT_COLORS.map((color) => (
            <span key={color} className="size-6 rounded-full" style={{ background: color }} />
          ))}
          <span className="size-6 rounded-full border-2 border-dashed border-(--lp-outline)" />
          <span className="size-6 rounded-full border-2 border-dashed border-(--lp-outline)" />
        </div>
      </div>
      <div className="lp-tile">
        <div className="font-bold text-(--lp-amber)">Encontro marcado</div>
        <div>Quinta, 21h · call no Discord · 5 vão</div>
      </div>
      <div className="max-w-[244px] self-start rounded-[16px_16px_16px_4px] bg-(--lp-raised) px-3 py-2.5">
        <div className="text-[13px] font-bold text-(--lp-violet)">Bia</div>
        chegaram no observatório? sem spoiler!
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section id="topo" aria-labelledby="lp-titulo" className="lp-section lp-hero lp-dots">
      <div className="lp-wrap lp-hero-row">
        <div className="lp-hero-copy">
          <h1 id="lp-titulo" className="lp-display">
            {LANDING_HEADLINE[0]}
            <br />
            <span className="text-(--lp-amber)">{LANDING_HEADLINE[1]}</span>
          </h1>
          <p className="lp-hero-lead">O Clube do Jogo é o jeito leve de manter os amigos por perto.</p>
          <div className="lp-acts">
            <LandingCta href={createHref}>
              <span className="lp-long">Criar o clube do meu grupo</span>
              <span className="lp-short">Criar clube</span>
            </LandingCta>
            <Link href={joinHref} className="lp-alt">
              <span className="lp-long">Recebi um convite</span>
              <span className="lp-short">Tenho convite</span>
            </Link>
          </div>
          <p className="lp-fine">
            Grátis · {channels.line} · <Link href={diaryHref}>Só quero organizar meus jogos →</Link>
          </p>
        </div>
        <div className="lp-stage" aria-hidden>
          <div className="lp-orbit">
            {[
              [377, 23],
              [377, 377],
              [23, 377],
              [23, 23],
            ].map(([left, top], index) => (
              <span key={index} className="lp-key" style={{ left, top, background: BRAND_SLOT_COLORS[index] }} />
            ))}
          </div>
          <HeroPhone />
          <HeroTalk />
        </div>
      </div>
    </section>
  );
}

function Conversation() {
  return (
    <section aria-labelledby="lp-conversa" className="lp-section bg-(--lp-amber) text-(--lp-ink)">
      <Bubble size={380} fill="#f9c262" dots="#eea52f" className="lp-drift" style={{ left: -90, top: -110 }} />
      <Bubble size={240} fill="#eea52f" className="lp-drift-2" style={{ right: "4%", bottom: -70 }} />
      <span aria-hidden className="lp-deco lp-pop size-[26px] rounded-full bg-[#eea52f]" style={{ left: "44%", top: 34, animationDelay: "1s" }} />
      <span aria-hidden className="lp-deco lp-pop size-[18px] rounded-full bg-[#f9c262]" style={{ left: "52%", bottom: 40, animationDelay: "3.5s" }} />
      <div className="lp-wrap lp-row">
        <div className="lp-rise lp-stack flex-[1_1_420px] gap-[18px]">
          <h2 id="lp-conversa" className="lp-display lp-h2">
            Todo grupo já teve essa conversa.
          </h2>
          <p className="m-0 max-w-[24em] text-[20px]">A vontade existe. Falta alguém decidir, um prazo e um lembrete. O clube cuida disso.</p>
        </div>
        <div className="lp-card lp-rise lp-stack flex-[1_1_450px] gap-2.5 rounded-[24px] bg-[#efe3cf] p-[22px] text-base" aria-label="Conversa de exemplo de um grupo">
          {chat.map((line, index) =>
            line.kind === "gap" ? (
              <div key={index} className="self-center rounded-full bg-(--lp-ink) px-3.5 py-1 text-sm font-bold text-(--lp-amber)">
                {line.text}
              </div>
            ) : (
              <div
                key={index}
                className={cn("max-w-[calc(80%+28px)] rounded-[16px] px-3.5 py-2 shadow-[0_1px_0_rgb(0_0_0/0.08)]", line.mine ? "self-end bg-[#d9fdd3]" : "self-start bg-white")}
              >
                <div className="text-[13px] font-bold" style={{ color: line.color }}>
                  {line.name}
                </div>
                <div>{line.text}</div>
              </div>
            ),
          )}
        </div>
      </div>
    </section>
  );
}

function StepHead({ title, number }: { title: string; number: number }) {
  return (
    <div className="lp-step-head">
      <h3 className="lp-display text-[26px]">{title}</h3>
      <span aria-hidden className="lp-display text-[34px] opacity-35">
        {number}
      </span>
    </div>
  );
}

function Steps() {
  return (
    <section id="como" aria-labelledby="lp-como" className="lp-section bg-(--lp-bg)">
      <div aria-hidden className="lp-deco lp-drift-2 size-[360px] rounded-full border-[40px] border-[#1e1d29]" style={{ right: -120, top: 40 }} />
      <div className="lp-wrap lp-stack gap-9">
        <h2 id="lp-como" className="lp-display lp-h2 lp-rise">
          Ao longo do mês…
        </h2>
        <ol className="lp-steps">
          <li className="lp-card lp-rise lp-step bg-(--lp-violet)">
            <StepHead title="Sugiram" number={1} />
            <p>Cada um indica o jogo que quer ver o grupo jogando.</p>
            <div aria-hidden className="lp-step-panel flex flex-col gap-2 p-3">
              {picks.map((pick) => (
                <div key={pick.title} className="flex items-center gap-2.5">
                  <span className="h-11 w-[34px] flex-none rounded-md" style={{ background: pick.cover }} />
                  <span>
                    <strong>{pick.title}</strong>
                    <br />
                    <span className="text-(--lp-muted)">indicado por {pick.by}</span>
                  </span>
                </div>
              ))}
            </div>
          </li>
          <li className="lp-card lp-rise lp-step bg-(--lp-teal)">
            <StepHead title="Votem" number={2} />
            <p>A votação fecha no prazo e o vencedor sai do baralho.</p>
            <div aria-hidden className="lp-step-panel lp-deck">
              <span className="lp-land" />
              <span className="lp-deck-side translate-x-3 -rotate-12" style={{ background: covers.ce }} />
              <span className="lp-flip">
                <span style={{ background: covers.ow }} />
                <span style={{ backgroundImage: CARD_BACK_ART }} />
              </span>
              <span className="lp-deck-side -translate-x-3 rotate-12" style={{ background: covers.de }} />
            </div>
          </li>
          <li className="lp-card lp-rise lp-step bg-(--lp-coral)">
            <StepHead title="Joguem" number={3} />
            <p>Cada um no seu ritmo, marcando até onde chegou.</p>
            <div aria-hidden className="lp-step-panel flex flex-col gap-[9px] p-3">
              {progress.map((row) => (
                <div key={row.name} className="grid grid-cols-[44px_minmax(0,1fr)_40px] items-center gap-2">
                  <span>{row.name}</span>
                  <span className="lp-bar">
                    <span style={{ width: row.share, background: row.color }} />
                  </span>
                  <span className="text-right text-(--lp-muted)">{row.share}</span>
                </div>
              ))}
            </div>
          </li>
          <li className="lp-card lp-rise lp-step bg-(--lp-amber)">
            <StepHead title="Conversem" number={4} />
            <p>Marquem o encontro onde der: em casa ou numa call.</p>
            <div aria-hidden className="mt-auto flex flex-col gap-2 text-sm">
              {[
                ["Sábado, 20h · casa da Bia", "Encontro de Outer Wilds · 5 vão"],
                ["Quinta, 21h · call no Discord", "Encontro de Celeste · 4 vão"],
              ].map(([when, what]) => (
                <div key={when} className="lp-step-panel mt-0 flex flex-col gap-0.5 px-3.5 py-3">
                  <strong>{when}</strong>
                  <span className="text-(--lp-text-3)">{what}</span>
                </div>
              ))}
            </div>
          </li>
        </ol>
        <p className="lp-display lp-rise flex items-center gap-3 text-[clamp(18px,1.8cqi,24px)] font-bold text-(--lp-text-3)">
          <Repeat aria-hidden className="size-[30px] flex-none text-(--lp-amber)" strokeWidth={2.4} />
          …e no mês seguinte, um jogo novo.
        </p>
      </div>
    </section>
  );
}

function TrackRow({ bubbles, back }: { bubbles: readonly TrackBubble[]; back?: boolean }) {
  return (
    <div className={cn("lp-track", back && "lp-track-back")}>
      {[...bubbles, ...bubbles].map((bubble, index) => (
        <span key={index} className={cn("lp-bubble", bubble.dark ? "bg-(--lp-ink) text-(--lp-text)" : "bg-(--lp-text) text-(--lp-ink)")}>
          <i style={{ background: bubble.color }} />
          <strong>{bubble.name}</strong> {bubble.text}
        </span>
      ))}
    </div>
  );
}

function Monthly() {
  return (
    <section aria-labelledby="lp-motivo" className="lp-section bg-(--lp-violet) px-0 text-(--lp-ink)">
      <Bubble size={460} fill="#a896ff" dots="#8b75f5" className="lp-drift" style={{ right: -80, top: -120 }} />
      <div className="lp-wrap lp-wrap-inset lp-rise lp-stack gap-5">
        <h2 id="lp-motivo" className="lp-display max-w-[11em] text-[clamp(38px,6cqi,92px)] leading-none tracking-[-0.02em]">
          Todo mês, um motivo para conversar.
        </h2>
        <p className="m-0 max-w-[30em] text-[clamp(18px,1.6cqi,22px)]">Mesmo com a correria, o grupo sempre tem assunto. Sem cobrança: quem atrasou alcança depois.</p>
      </div>
      <div aria-hidden className="lp-tracks">
        <TrackRow bubbles={trackA} />
        <TrackRow bubbles={trackB} back />
      </div>
    </section>
  );
}

function Year() {
  return (
    <section aria-labelledby="lp-ano" className="lp-section bg-(--lp-ink)">
      <div aria-hidden className="lp-deco lp-drift grid -rotate-[8deg] grid-cols-[repeat(3,70px)] gap-2.5" style={{ left: -60, bottom: -80 }}>
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <span key={index} className={cn("h-24 rounded-[10px]", index % 2 ? "bg-[#262535]" : "bg-[#2a2939]")} />
        ))}
      </div>
      <div className="lp-wrap lp-row">
        <div className="lp-rise lp-stack flex-[1_1_380px] gap-4">
          <h2 id="lp-ano" className="lp-display lp-h2">
            Um ano de clube vira história.
          </h2>
          <p className="m-0 max-w-[24em] text-[19px] text-(--lp-text-3)">
            Cada jogo do mês vai para a estante. Em dezembro, o grupo elege o jogo do ano e ganha uma retrospectiva.
          </p>
        </div>
        <div className="lp-card lp-rise lp-stack flex-[1_1_578px] gap-5 rounded-[28px] bg-(--lp-raised) p-[26px]" aria-label="Retrospectiva de exemplo">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <strong className="lp-display text-[22px] font-bold">Noite de Sexta · 2026</strong>
            <span className="text-sm text-(--lp-muted)">Retrospectiva de exemplo</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {yearStats.map(([value, label, color]) => (
              <div key={label}>
                <div className="lp-display text-[42px]" style={{ color }}>
                  {value}
                </div>
                <div className="text-(--lp-text-3)">{label}</div>
              </div>
            ))}
          </div>
          <div aria-hidden className="grid grid-cols-6 gap-2">
            {shelf.map((game) => (
              <div
                key={game.title}
                title={game.title}
                className={cn("aspect-[3/4] rounded-lg", game.winner && "outline-3 -outline-offset-3 outline-(--lp-amber)")}
                style={{ background: game.cover }}
              />
            ))}
            <div className="grid aspect-[3/4] place-items-center rounded-lg border-2 border-dashed border-[#6b6987] text-[13px] font-bold text-(--lp-muted)">dez</div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[16px] bg-(--lp-violet) px-4 py-3 text-(--lp-ink)">
            <span className="font-extrabold">Jogo do ano do clube</span>
            <span>Outer Wilds, com 5 de 6 votos</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Diary() {
  return (
    <section id="diario" aria-labelledby="lp-diario" className="lp-section bg-(--lp-teal) text-(--lp-ink)">
      <Pad size={300} colors={["#1f978f", "#2bbab0"]} className="lp-drift-2" style={{ right: -70, top: -60 }} />
      <Pad size={180} colors={["#2bbab0", "#1f978f"]} className="lp-drift" style={{ left: "38%", bottom: -60 }} />
      <div className="lp-wrap lp-row flex-wrap-reverse">
        <div aria-hidden className="lp-rise lp-diary-art relative flex-[1_1_540px] pb-[60px]">
          <div className="lp-card max-w-[566px] overflow-hidden rounded-[26px] bg-(--lp-ink) text-(--lp-text)">
            <div className="relative h-[170px] overflow-hidden bg-(--lp-screen)">
              {band.map((piece) => (
                <span
                  key={piece.left}
                  className="absolute inset-y-0 w-[30%] [clip-path:polygon(18%_0,100%_0,82%_100%,0_100%)]"
                  style={{ left: piece.left, background: piece.cover }}
                />
              ))}
            </div>
            <div className="flex flex-col items-center gap-1 px-[22px] pb-[22px] text-center">
              <span className="relative -mt-[52px] grid size-[104px] place-items-center rounded-full border-[6px] border-(--lp-ink) bg-(--lp-violet) lp-display text-[34px] text-(--lp-ink)">
                B
              </span>
              <strong className="mt-1 text-[22px]">Bia Moraes</strong>
              <span className="text-[15px] text-(--lp-text-3)">Zerando tudo que tem farol.</span>
              <div className="mb-2 mt-3.5 grid w-full grid-cols-4 gap-2">
                {profileStats.map(([value, label]) => (
                  <span key={label}>
                    <strong className="text-[20px]">{value}</strong>
                    <br />
                    <span className="text-[13px] text-(--lp-muted)">{label}</span>
                  </span>
                ))}
              </div>
              <span className="self-start text-[15px] font-extrabold">Favoritos</span>
              <div className="mt-1.5 grid w-full grid-cols-4 gap-2">
                {favorites.map((game) => (
                  <span key={game.title} title={game.title} className="aspect-[3/4] rounded-lg" style={{ background: game.cover }} />
                ))}
              </div>
            </div>
          </div>
          <div className="lp-card lp-wide absolute bottom-0 right-0 flex w-[304px] rotate-2 flex-col gap-2 rounded-[20px] bg-(--lp-text) p-3.5 text-(--lp-ink)">
            <span className="text-[15px] font-extrabold">Diário</span>
            {diary.map((entry) => (
              <div key={entry.title} className="grid grid-cols-[32px_minmax(0,1fr)] items-center gap-2.5">
                <span className="h-[42px] w-8 rounded-[5px]" style={{ background: entry.cover }} />
                <span className="text-sm leading-[1.3]">
                  <strong>{entry.title}</strong>
                  <br />
                  <span className="text-[#5b5470]">{entry.status}</span> <span className="text-[#b8741c]">{entry.stars}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="lp-rise lp-stack flex-[1_1_360px] gap-4">
          <h2 id="lp-diario" className="lp-display lp-h2">
            Também é o seu diário de jogos.
          </h2>
          <p className="m-0 max-w-[24em] text-[19px]">
            Anote o que jogou, dê nota, escreva resenhas e monte listas. Seu perfil mostra seus favoritos para quem você quiser.
          </p>
          <Link href={diaryHref} className="lp-press lp-press-ink lp-act-end self-start">
            Começar meu diário
          </Link>
        </div>
      </div>
    </section>
  );
}

function AndroidIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="28" height="28" fill="#3ddc84">
      <path d="M17.6 9.48 19.44 6.3a.38.38 0 0 0-.66-.38l-1.86 3.22a11.4 11.4 0 0 0-9.84 0L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52ZM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z" />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
      <path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.2 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.5-3.9ZM14 5.4c.7-.8 1.1-1.9 1-3-1 0-2.1.6-2.8 1.4-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.5 2.8-1.3Z" />
    </svg>
  );
}

function GlobeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5Z" />
    </svg>
  );
}

function Apps() {
  return (
    <section id="apps" aria-labelledby="lp-apps" className="lp-section bg-(--lp-ink)">
      <div aria-hidden className="lp-deco lp-drift size-[220px] rounded-full border-[30px] border-[#262535]" style={{ right: "6%", top: -50 }} />
      <div className="lp-wrap flex flex-wrap items-center justify-between gap-x-16 gap-y-10">
        <div className="lp-rise lp-stack max-w-[600px] flex-[1_1_420px] gap-6">
          <h2 id="lp-apps" className="lp-display lp-h2">
            Onde estiver.
          </h2>
          <div className="lp-channels">
            <a href={ANDROID_APK_PATH} className="lp-channel">
              <AndroidIcon />
              <span>
                <small>Baixar o APK</small>
                <strong>Android</strong>
              </span>
            </a>
            {iphoneUrl ? (
              <a href={iphoneUrl} className="lp-channel" rel="noopener">
                <AppleIcon />
                <span>
                  <small>Pelo TestFlight</small>
                  <strong>iPhone</strong>
                </span>
              </a>
            ) : (
              <span className="lp-channel" aria-disabled="true">
                <AppleIcon />
                <span>
                  <small>Em breve</small>
                  <strong>iPhone</strong>
                </span>
              </span>
            )}
            <Link href="/entrar" className="lp-channel">
              <GlobeIcon />
              <span>
                <small>Sem instalar</small>
                <strong>Navegador</strong>
              </span>
            </Link>
          </div>
        </div>
        <div aria-hidden className="lp-rise lp-wide relative h-[330px] flex-[0_1_520px]">
          <div className="absolute left-0 top-2.5 w-[420px]">
            <div className="flex h-[250px] overflow-hidden rounded-[18px_18px_6px_6px] border-[10px] border-(--lp-frame) bg-(--lp-screen)">
              <div className="flex w-[70px] flex-col gap-2.5 bg-(--lp-bg) px-3 py-3.5">
                <span className="h-2.5 rounded-[5px] bg-(--lp-violet)" />
                <span className="h-2.5 rounded-[5px] bg-(--lp-frame)" />
                <span className="h-2.5 rounded-[5px] bg-(--lp-frame)" />
                <span className="h-2.5 rounded-[5px] bg-(--lp-frame)" />
              </div>
              <div className="flex flex-1 flex-col gap-2.5 p-3.5 text-[13px]">
                <strong className="text-[15px]">Noite de Sexta</strong>
                <div className="flex gap-2.5">
                  <span className="h-[120px] w-24 flex-none rounded-[10px]" style={{ background: covers.ow }} />
                  <span className="flex flex-1 flex-col gap-2">
                    <span className="text-(--lp-muted)">Jogo do mês</span>
                    <strong className="text-base">Outer Wilds</strong>
                    <span className="lp-bar">
                      <span className="w-[67%] bg-(--lp-teal)" />
                    </span>
                    <span className="font-bold text-(--lp-amber)">Encontro quinta, 21h</span>
                  </span>
                </div>
              </div>
            </div>
            <div className="-mx-[30px] h-3.5 rounded-b-[14px] bg-(--lp-frame)" />
          </div>
          <div className="absolute right-0 top-[60px] flex h-[270px] w-[150px] flex-col gap-2 rounded-[26px] border-8 border-(--lp-outline) bg-(--lp-screen) px-2.5 py-3.5 text-xs shadow-[-12px_14px_30px_rgb(0_0_0/0.45)]">
            <strong className="text-[13px]">Noite de Sexta</strong>
            <span className="h-24 rounded-[10px]" style={{ background: covers.ow }} />
            <span className="lp-bar h-1.5">
              <span className="w-[67%] bg-(--lp-teal)" />
            </span>
            <span className="font-bold text-(--lp-amber)">Quinta, 21h</span>
            <span className="flex gap-[3px]">
              {BRAND_SLOT_COLORS.map((color) => (
                <span key={color} className="size-3.5 rounded-full" style={{ background: color }} />
              ))}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section id="temas" aria-labelledby="lp-preco" className="lp-section bg-(--lp-bg)">
      <div className="lp-wrap lp-stack gap-8">
        <div className="lp-rise flex flex-wrap items-end gap-x-16 gap-y-6">
          <div className="lp-stack flex-[1_1_460px] gap-3.5">
            <h2 id="lp-preco" className="lp-display lp-h2">
              Grátis para o grupo inteiro.
            </h2>
            <p className="m-0 max-w-[28em] text-[19px] text-(--lp-text-3)">
              Clube, votação, encontros e diário são grátis, e vão continuar assim. Pago será só o opcional: visuais e recursos caros de manter, como clubes muito grandes.
            </p>
          </div>
          <div className="lp-card lp-stack flex-[0_1_346px] gap-1 rounded-[22px] bg-(--lp-ink) p-5">
            <span className="text-(--lp-muted)">Temas a partir de</span>
            <span className="lp-display text-[46px] text-(--lp-amber)">{themePrice}</span>
            <span className="text-(--lp-text-3)">Pagamento único. O tema fica com o clube.</span>
          </div>
        </div>
        <ul className="lp-themes lp-rise">
          {themes.map((theme) => {
            const [ink, line, block] = theme.colors;
            return (
              <li key={theme.id} className="flex flex-col gap-2.5">
                <div
                  aria-hidden
                  className="flex aspect-[3/4] flex-col gap-2.5 rounded-[22px] border-2 border-(--lp-frame) p-3.5"
                  style={{ background: theme.background }}
                >
                  <span className="h-3 w-3/5 rounded-md" style={{ background: ink }} />
                  <span className="flex-1 rounded-xl" style={{ background: block === theme.background ? line : block }} />
                  <span className="h-2.5 w-4/5 rounded-[5px]" style={{ background: line }} />
                  <span className="h-2.5 w-1/2 rounded-[5px]" style={{ background: line }} />
                  <span className="h-[30px] rounded-full" style={{ background: ink }} />
                </div>
                <div className="flex justify-between gap-2">
                  <strong>{theme.name}</strong>
                  <span className="text-(--lp-muted)">
                    {theme.id === DEFAULT_THEME ? "Padrão" : theme.availability === "reward" ? "Conquista" : themePrice}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section id="perguntas" aria-labelledby="lp-perguntas" className="lp-section bg-(--lp-ink)">
      <div className="lp-stack mx-auto max-w-[900px] gap-6">
        <h2 id="lp-perguntas" className="lp-display lp-h2 lp-rise">
          Perguntas
        </h2>
        <div className="lp-faq lp-stack gap-2.5">
          {faq(channels.appAnswer).map((item) => (
            <details key={item.id} id={`pergunta-${item.id}`} className="lp-rise">
              <summary>
                <ChevronRight aria-hidden className="size-5 text-(--lp-amber)" strokeWidth={2.6} />
                {item.question}
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Start() {
  return (
    <section id="criar" aria-labelledby="lp-criar" className="lp-section bg-(--lp-coral) text-(--lp-ink)">
      <Bubble size={420} fill="#fb8274" dots="#ec5a4b" className="lp-drift" style={{ left: -120, bottom: -150 }} />
      <span aria-hidden className="lp-deco lp-pop size-[30px] rounded-full bg-[#ec5a4b]" style={{ left: "38%", top: 36, animationDelay: ".5s" }} />
      <span aria-hidden className="lp-deco lp-pop size-5 rounded-full bg-[#fb8274]" style={{ right: "5%", top: 60, animationDelay: "2.6s" }} />
      <div className="lp-wrap lp-row">
        <div className="lp-rise lp-stack flex-[1_1_420px] gap-[22px]">
          <h2 id="lp-criar" className="lp-display text-[clamp(34px,4.6cqi,66px)] leading-[1.02]">
            Agora é com o seu grupo.
          </h2>
          <p className="m-0 max-w-[22em] text-[20px]">Crie o clube em um minuto. Ou mande a ideia para o grupo antes.</p>
          <LandingCta href={createHref} className="lp-act-end self-start">
            Criar o clube
          </LandingCta>
        </div>
        <div className="lp-rise flex-[1_1_420px]">
          <InviteMessage initial={`${INVITE_MESSAGE}\n${siteHost()}`} />
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span>Clube do Jogo · um produto Prismasoft</span>
        <nav aria-label="Rodapé" className="flex flex-wrap gap-x-5">
          <Link href="/sobre">Sobre</Link>
          <Link href="/legal/privacidade">Privacidade</Link>
          <Link href="/legal/termos">Termos</Link>
          <Link href="/legal/comunidade">Comunidade</Link>
        </nav>
      </div>
    </footer>
  );
}

export function Landing({ home = false }: { home?: boolean }) {
  return (
    <div className={cn("lp", landingFonts)} style={palette}>
      <script dangerouslySetInnerHTML={{ __html: appBannerScript }} />
      {home && <MemberRedirect />}
      <AppBanner />
      <Header />
      <main>
        <Hero />
        <Conversation />
        <Steps />
        <Monthly />
        <Year />
        <Diary />
        <Apps />
        <Pricing />
        <Questions />
        <Start />
      </main>
      <Footer />
    </div>
  );
}
