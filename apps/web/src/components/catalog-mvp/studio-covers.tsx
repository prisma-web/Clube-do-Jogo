import Link from "next/link";
import { GameCover } from "@/components/game-cover";
import styles from "./studio.module.css";
import { readStudio } from "./studio-data";
import { coverShape, editionList, storedCover, type RawGame, type StudioRow } from "./studio-model";
import { formatNumber, StudioShell } from "./studio-shell";

type Sample = { row: StudioRow; game: RawGame };

/** One cover in the app's frames: the 3:4 card and the two list thumbnails. */
function Specimen({
  title,
  note,
  href,
  src,
  editions,
}: {
  title: string;
  note: string;
  href?: string;
  src?: string;
  editions?: { title: string; cover: string }[];
}) {
  return (
    <div className={styles.labItem} data-cover-specimen>
      <div className={styles.labFrame}>
        <GameCover className="size-full object-cover" src={src} alt={`Capa de ${title}`} editions={editions} loading="eager" />
      </div>
      <div className={styles.labThumbs}>
        <div className={styles.labThumb}>
          <GameCover className="size-full object-cover" src={src} alt="" editions={editions} loading="eager" />
        </div>
        <div className={styles.labThumbWide}>
          <GameCover className="size-full object-cover" src={src} alt="" editions={editions} loading="eager" />
        </div>
      </div>
      {href ? <Link href={href}>{title}</Link> : <strong>{title}</strong>}
      <span className={styles.muted}>{note}</span>
    </div>
  );
}

function Group({ id, title, lede, children }: { id: string; title: string; lede: string; children: React.ReactNode }) {
  return (
    <section className={`${styles.card} ${styles.wide}`} aria-labelledby={id} data-cover-group={id}>
      <div className={styles.cardHead}>
        <h2 id={id}>{title}</h2>
        <span>{lede}</span>
      </div>
      <div className={styles.labGrid}>{children}</div>
    </section>
  );
}

/**
 * Cover lab: the app's GameCover with real catalog covers in every layout it supports.
 * Real paired releases come from the snapshot; the 3 to 5 edition packs are assembled here
 * from edition covers of different games, only to review the geometry.
 */
export async function StudioCovers() {
  const { rows, byId, snapshot } = await readStudio();
  const samples: Sample[] = rows.flatMap((row) => {
    const game = byId.get(row.id);
    return game && row.readiness === "ready" && row.hasCover ? [{ row, game }] : [];
  });
  const shaped = (shape: string, count: number) =>
    samples.filter(({ game, row }) => coverShape(game) === shape && row.editionCount < 2).slice(0, count);
  const bundles = samples.filter(({ row }) => row.editionCount >= 2);
  const pool = bundles.flatMap(({ game }) => editionList(game).map(({ title, cover }) => ({ title, cover })));
  const assembled = [3, 4, 5].flatMap((count) =>
    pool.length >= count * 2
      ? [
          { count, editions: pool.slice(0, count) },
          { count, editions: pool.filter((_, index) => index % 2 === 1).slice(-count) },
        ]
      : [],
  );
  const dimensions = ({ game }: Sample) => {
    const { width, height } = storedCover(game);
    return width ? `${width}×${height}` : "dimensões desconhecidas";
  };
  const specimen = (sample: Sample, note: string) => (
    <Specimen
      key={sample.row.id}
      title={sample.row.title}
      note={`${note} · ${dimensions(sample)}`}
      href={`/mvp/game/${sample.row.id}`}
      src={sample.row.coverSrc}
    />
  );
  return (
    <StudioShell section="covers" updatedAt={snapshot.stats.updatedAt}>
      <div className={styles.pageTitle}>
        <h1>Capas no app</h1>
        <p className={styles.small}>
          O componente <code>GameCover</code> do app com capas reais do snapshot, no card 3:4 e nas
          miniaturas das listas. {formatNumber(bundles.length)} fichas com pacote de edições.
        </p>
      </div>
      <div className={styles.grid}>
        <Group id="lab-vertical" title="Capa vertical" lede="preenche o quadro, como antes">
          {shaped("vertical", 6).map((sample) => specimen(sample, "vertical"))}
        </Group>
        <Group id="lab-horizontal" title="Capa horizontal" lede="arte inteira sobre cópia ampliada, desfocada e escurecida, com vinheta">
          {shaped("horizontal", 6).map((sample) => specimen(sample, "horizontal"))}
        </Group>
        <Group id="lab-square" title="Capa quadrada" lede="mesma regra da horizontal: o logo nunca é cortado">
          {shaped("square", 6).map((sample) => specimen(sample, "quadrada"))}
        </Group>
        <Group id="lab-bundles" title="Pacotes de edições" lede="lançamentos em par: uma ficha, uma capa por edição, cortes em diagonal">
          {bundles.slice(0, 18).map((sample) => specimen(sample, `${sample.row.editionCount} edições`))}
          {!bundles.length && <p className={styles.empty}>Nenhuma ficha com edições neste snapshot.</p>}
        </Group>
        <Group id="lab-assembled" title="Geometria de 3, 4 e 5 edições" lede="montagem de teste com capas de fichas diferentes; não existe no catálogo">
          {assembled.map(({ count, editions }, index) => (
            <Specimen key={index} title={`${count} edições`} note="montagem de teste" editions={editions} />
          ))}
          {!assembled.length && <p className={styles.empty}>Faltam capas de edições para montar o teste.</p>}
        </Group>
        <Group id="lab-fallback" title="Sem imagem" lede="sem fonte ou com download falho">
          <Specimen title="Jogo sem capa" note="sem fonte" />
          <Specimen title="Capa com falha" note="URL inexistente" src="/api/local-catalog/00000000-0000-4000-8000-000000000000/cover" />
        </Group>
      </div>
    </StudioShell>
  );
}
