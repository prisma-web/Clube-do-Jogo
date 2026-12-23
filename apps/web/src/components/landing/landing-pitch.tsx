import { ButtonLink } from "@/components/ui/button";
import { CREATE_CLUB_PATH, JOIN_CLUB_PATH } from "@/lib/club-flows";
import { LANDING_HEADLINE } from "@/lib/landing";
import { signInHref } from "@/lib/redirects";
import { cn } from "@/lib/utils";
import { landingFonts } from "./landing-fonts";

export function LandingPitch() {
  return (
    <section aria-labelledby="pitch-titulo" className={cn("mx-auto w-full max-w-3xl pb-14 pt-8 sm:pt-16", landingFonts)}>
      <h1 id="pitch-titulo" className="font-(family-name:--lp-font-display) text-[2.25rem] font-extrabold leading-[1.05] tracking-[-0.02em] text-label sm:text-[3.5rem]">
        {LANDING_HEADLINE[0]}
        <br />
        <span className="text-accent-text">{LANDING_HEADLINE[1]}</span>
      </h1>
      <p className="mt-5 max-w-xl text-title3 font-normal text-label-2">O Clube do Jogo é o jeito leve de manter os amigos por perto.</p>
      <div className="mt-8 flex flex-wrap justify-end gap-3 sm:justify-start">
        <ButtonLink href={signInHref(JOIN_CLUB_PATH)} variant="gray" size="lg">
          Tenho convite
        </ButtonLink>
        <ButtonLink href={signInHref(CREATE_CLUB_PATH)} size="lg">
          Criar clube
        </ButtonLink>
      </div>
      <ButtonLink href="/sobre" variant="plain" className="mt-4 px-0">
        Conheça o Clube do Jogo
      </ButtonLink>
    </section>
  );
}
