'use client';

import { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, Lock, Share2, Users, UserRound } from 'lucide-react';
import {
  gameCoverUrl,
  type AvatarCrop,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { useApp } from '@/components/app-provider';
import { Avatar } from '@/components/ui/avatar';
import { cn, initials } from '@/lib/utils';
import { CoverImage, formatCount, formatRating, memberName, MemberPicker } from './retrospective-shared';

type PassportSubject = 'member' | 'club';

interface PassportCover {
  title: string;
  url: string;
}

interface PassportStat {
  label: string;
  value: string;
}

interface PassportModel {
  eyebrow: string;
  title: string;
  subtitle: string;
  avatarUrl: string | null;
  avatarCrop: AvatarCrop | null;
  isClub: boolean;
  covers: PassportCover[];
  stats: PassportStat[];
  shareText: string;
  fileName: string;
}

interface PassportPalette {
  background: string;
  surface: string;
  foreground: string;
  muted: string;
  accent: string;
  font: string;
}

interface RetrospectivePassportProps {
  data: RetrospectiveYearData;
  personal: RetrospectivePersonalSummary | null;
  scale: RatingScale;
  onSelectMember: (id: string) => void;
}

const CANVAS_WIDTH = 1080;
const CANVAS_HEIGHT = 1350;
const COVER_LIMIT = 6;

function yearSpan(data: RetrospectiveYearData): string {
  const first = data.stages[0];
  const last = data.stages[data.stages.length - 1];
  if (!first || !last) return String(data.year);
  if (first === last) return `${first.shortMonth.toLowerCase()}/${data.year}`;
  return `${first.shortMonth.toLowerCase()} – ${last.shortMonth.toLowerCase()}/${data.year}`;
}

function buildModel(data: RetrospectiveYearData, personal: RetrospectivePersonalSummary | null, subject: PassportSubject, showRating: boolean, scale: RatingScale): PassportModel {
  const span = yearSpan(data);
  if (subject === 'member' && personal) {
    const played = personal.stages
      .filter(stage => stage.status !== 'not_started')
      .sort((left, right) => Number(right.status === 'finished') - Number(left.status === 'finished') || (right.rating ?? -1) - (left.rating ?? -1));
    const stats: PassportStat[] = [
      { label: 'Finalizados', value: `${personal.finishedCount}/${personal.totalCycles}` },
      { label: 'Horas', value: `${formatCount(personal.estimatedHours)} h` },
      { label: 'Sequência', value: String(personal.longestStreak) },
      { label: 'Comentários', value: formatCount(personal.commentsCount) },
    ];
    if (showRating && personal.averageRating !== null) stats.push({ label: 'Nota média', value: formatRating(personal.averageRating, scale) });
    const name = memberName(personal.profile);
    return {
      eyebrow: `Retrospectiva ${data.year}`,
      title: name,
      subtitle: `Passaporte do Clube do Jogo · ${span}`,
      avatarUrl: personal.profile.avatar_url,
      avatarCrop: personal.profile.avatar_crop ?? null,
      isClub: false,
      covers: played.slice(0, COVER_LIMIT).map(stage => ({ title: stage.game.title, url: gameCoverUrl(stage.game.image_url) })),
      stats,
      shareText: `${name} na Retrospectiva ${data.year} do Clube do Jogo: ${personal.finishedCount} de ${personal.totalCycles} jogos finalizados, ${formatCount(personal.estimatedHours)} h de jornada${showRating && personal.averageRating !== null ? ` e nota média ${formatRating(personal.averageRating, scale)}` : ''}.`,
      fileName: `retrospectiva-${data.year}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'membro'}.png`,
    };
  }
  const rated = data.stages.flatMap(stage => stage.averageRating === null ? [] : [stage.averageRating]);
  const clubAverage = rated.length ? rated.reduce((sum, value) => sum + value, 0) / rated.length : null;
  const ranked = [...data.stages].sort((left, right) => (right.averageRating ?? -1) - (left.averageRating ?? -1));
  const stats: PassportStat[] = [
    { label: 'Ciclos', value: String(data.stages.length) },
    { label: 'Zeradas', value: formatCount(data.totalFinishes) },
    { label: 'Horas', value: `${formatCount(data.totalEstimatedHours)} h` },
    { label: 'Comentários', value: formatCount(data.totalComments) },
  ];
  if (showRating && clubAverage !== null) stats.push({ label: 'Nota média', value: formatRating(clubAverage, scale) });
  return {
    eyebrow: `Retrospectiva ${data.year}`,
    title: 'Clube do Jogo',
    subtitle: `${data.members.length} membros · ${span}`,
    avatarUrl: null,
    avatarCrop: null,
    isClub: true,
    covers: ranked.slice(0, COVER_LIMIT).map(stage => ({ title: stage.game.title, url: gameCoverUrl(stage.game.image_url) })),
    stats,
    shareText: `Retrospectiva ${data.year} do Clube do Jogo: ${data.stages.length} ciclos, ${formatCount(data.totalFinishes)} zeradas e ${formatCount(data.totalEstimatedHours)} h de jornada juntos.`,
    fileName: `retrospectiva-${data.year}-clube.png`,
  };
}

function readPalette(): PassportPalette {
  const root = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
  return {
    background: read('--background', '#08080a'),
    surface: read('--surface', '#101014'),
    foreground: read('--foreground', '#f4f4f5'),
    muted: read('--color-zinc-400', '#a1a1aa'),
    accent: read('--color-violet-400', '#a78bfa'),
    font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
  };
}

function loadImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function drawCoverImage(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const ratio = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / ratio;
  const sourceHeight = height / ratio;
  context.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2, sourceWidth, sourceHeight, x, y, width, height);
}

function wrapLines(context: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth || !current) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/.{0,2}$/, '')}…`;
  return kept;
}

function drawPassport(canvas: HTMLCanvasElement, model: PassportModel, palette: PassportPalette, avatar: HTMLImageElement | null, covers: Array<HTMLImageElement | null>) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas indisponível neste navegador.');
  const font = (weight: number, size: number) => `${weight} ${size}px ${palette.font}`;
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = palette.background;
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const glow = context.createRadialGradient(CANVAS_WIDTH / 2, 0, 40, CANVAS_WIDTH / 2, 0, 760);
  glow.addColorStop(0, palette.accent);
  glow.addColorStop(1, 'transparent');
  context.globalAlpha = 0.28;
  context.fillStyle = glow;
  context.fillRect(0, 0, CANVAS_WIDTH, 760);
  context.globalAlpha = 1;

  const avatarSize = 128;
  const avatarX = 80;
  const avatarY = 92;
  context.save();
  context.beginPath();
  context.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
  context.closePath();
  context.fillStyle = palette.surface;
  context.fill();
  context.clip();
  if (avatar) drawCoverImage(context, avatar, avatarX, avatarY, avatarSize, avatarSize);
  else {
    context.fillStyle = palette.accent;
    context.font = font(900, 48);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(model.isClub ? 'CJ' : initials(model.title), avatarX + avatarSize / 2, avatarY + avatarSize / 2);
  }
  context.restore();
  context.lineWidth = 4;
  context.strokeStyle = palette.accent;
  context.beginPath();
  context.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2 + 4, 0, Math.PI * 2);
  context.stroke();

  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = palette.accent;
  context.font = font(900, 26);
  context.fillText(model.eyebrow.toUpperCase(), 248, 132);
  context.fillStyle = palette.foreground;
  context.font = font(900, 64);
  context.fillText(wrapLines(context, model.title, 760, 1)[0], 248, 196);
  context.fillStyle = palette.muted;
  context.font = font(700, 28);
  context.fillText(model.subtitle, 248, 240);

  const columns = 3;
  const gap = 28;
  const gridTop = 300;
  const statsTop = CANVAS_HEIGHT - 250;
  const rowsCount = Math.max(1, Math.ceil(model.covers.length / columns));
  const coverHeight = Math.min(((CANVAS_WIDTH - 160 - gap * (columns - 1)) / columns) * (4 / 3), (statsTop - 48 - gridTop - gap * (rowsCount - 1)) / rowsCount);
  const coverWidth = coverHeight * (3 / 4);
  const gridLeft = (CANVAS_WIDTH - (coverWidth * columns + gap * (columns - 1))) / 2;
  model.covers.forEach((cover, index) => {
    const x = gridLeft + (index % columns) * (coverWidth + gap);
    const y = gridTop + Math.floor(index / columns) * (coverHeight + gap);
    context.save();
    context.beginPath();
    context.roundRect(x, y, coverWidth, coverHeight, 24);
    context.closePath();
    context.fillStyle = palette.surface;
    context.fill();
    context.clip();
    const image = covers[index];
    if (image) drawCoverImage(context, image, x, y, coverWidth, coverHeight);
    else {
      context.fillStyle = palette.accent;
      context.globalAlpha = 0.16;
      context.fillRect(x, y, coverWidth, coverHeight);
      context.globalAlpha = 1;
      context.fillStyle = palette.foreground;
      context.font = font(900, 30);
      context.textAlign = 'center';
      wrapLines(context, cover.title, coverWidth - 40, 4).forEach((line, lineIndex, lines) => {
        context.fillText(line, x + coverWidth / 2, y + coverHeight / 2 - ((lines.length - 1) * 38) / 2 + lineIndex * 38);
      });
      context.textAlign = 'left';
    }
    context.restore();
  });

  const statGap = 20;
  const statWidth = (CANVAS_WIDTH - 160 - statGap * (model.stats.length - 1)) / Math.max(1, model.stats.length);
  model.stats.forEach((stat, index) => {
    const x = 80 + index * (statWidth + statGap);
    context.beginPath();
    context.roundRect(x, statsTop, statWidth, 130, 22);
    context.fillStyle = palette.surface;
    context.fill();
    context.fillStyle = palette.foreground;
    context.font = font(900, 42);
    context.fillText(wrapLines(context, stat.value, statWidth - 40, 1)[0], x + 22, statsTop + 64);
    context.fillStyle = palette.muted;
    context.font = font(800, 16);
    context.fillText(wrapLines(context, stat.label.toUpperCase(), statWidth - 36, 1)[0], x + 22, statsTop + 102);
  });

  context.fillStyle = palette.muted;
  context.font = font(700, 22);
  context.fillText('Clube do Jogo · anotações pessoais nunca aparecem neste cartão', 80, CANVAS_HEIGHT - 64);
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Não foi possível gerar a imagem.')), 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

function isSecurityError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'SecurityError';
}

async function renderPassportPng(model: PassportModel): Promise<Blob> {
  const palette = readPalette();
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const [avatar, ...covers] = await Promise.all([loadImage(model.avatarUrl), ...model.covers.map(cover => loadImage(cover.url))]);
  drawPassport(canvas, model, palette, avatar, covers);
  try {
    return await canvasBlob(canvas);
  } catch (error) {
    if (!isSecurityError(error)) throw error;
    drawPassport(canvas, model, palette, null, covers.map(() => null));
    return canvasBlob(canvas);
  }
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function copySummary(text: string, notify: (message: string) => void) {
  try {
    await navigator.clipboard.writeText(text);
    notify('Resumo copiado');
  } catch {
    notify('Não foi possível compartilhar o cartão.');
  }
}

function PassportPreview({ model }: { model: PassportModel }) {
  return (
    <div className="relative mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-[28px] border border-white/10 bg-zinc-950 p-5 shadow-2xl sm:p-6">
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-violet-500/20 to-transparent" />
      <div className="relative flex items-center gap-3.5">
        {model.isClub
          ? <span className="grid size-14 shrink-0 place-items-center rounded-full border-2 border-violet-400/60 bg-violet-500/10 text-violet-200"><Users className="size-6" /></span>
          : <Avatar src={model.avatarUrl} crop={model.avatarCrop} name={model.title} className="size-14 border-2 border-violet-400/60 text-base" />}
        <div className="min-w-0">
          <span className="block text-[9px] font-black uppercase tracking-[0.2em] text-violet-300">{model.eyebrow}</span>
          <strong className="block truncate text-xl font-black text-zinc-50">{model.title}</strong>
          <span className="block truncate text-[11px] font-bold text-zinc-500">{model.subtitle}</span>
        </div>
      </div>
      <div className="relative mt-4 grid grid-cols-3 gap-2">
        {model.covers.map(cover => <span key={cover.title} className="block aspect-[3/4] overflow-hidden rounded-xl bg-zinc-900"><CoverImage src={cover.url} alt={cover.title} /></span>)}
      </div>
      <div className="absolute inset-x-5 bottom-5 grid gap-1.5 sm:inset-x-6 sm:bottom-6" style={{ gridTemplateColumns: `repeat(${Math.max(1, model.stats.length)}, minmax(0, 1fr))` }}>
        {model.stats.map(stat => (
          <div key={stat.label} className="min-w-0 rounded-xl bg-white/[0.04] px-2 py-2">
            <strong className="block truncate text-sm font-black tabular-nums text-zinc-100">{stat.value}</strong>
            <span className="block truncate text-[8px] font-black uppercase tracking-wider text-zinc-500">{stat.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RetrospectivePassport({ data, personal, scale, onSelectMember }: RetrospectivePassportProps) {
  const { notify } = useApp();
  const [subject, setSubject] = useState<PassportSubject>(personal ? 'member' : 'club');
  const [showRating, setShowRating] = useState(true);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const activeSubject = personal ? subject : 'club';
  const model = useMemo(() => buildModel(data, personal, activeSubject, showRating, scale), [activeSubject, data, personal, scale, showRating]);

  async function download() {
    setBusy('download');
    try {
      downloadBlob(await renderPassportPng(model), model.fileName);
    } catch {
      notify('Não foi possível gerar a imagem do cartão.');
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    setBusy('share');
    try {
      if (typeof navigator.share === 'function') {
        const file = new File([await renderPassportPng(model)], model.fileName, { type: 'image/png' });
        const payload: ShareData = navigator.canShare?.({ files: [file] })
          ? { title: model.eyebrow, text: model.shareText, files: [file] }
          : { title: model.eyebrow, text: model.shareText };
        await navigator.share(payload);
        return;
      }
      await copySummary(model.shareText, notify);
    } catch (error) {
      if (!isAbort(error)) await copySummary(model.shareText, notify);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <PassportPreview model={model} />
      <div className="space-y-4">
        <section className="rounded-3xl border border-white/8 bg-white/[0.025] p-4 sm:p-5">
          <div role="radiogroup" aria-label="Cartão de" className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/8 bg-black/20 p-1">
            <button type="button" role="radio" aria-checked={activeSubject === 'member'} disabled={!personal} onClick={() => setSubject('member')} className={cn('inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition disabled:opacity-40', activeSubject === 'member' ? 'bg-violet-500/15 text-violet-200' : 'text-zinc-500')}><UserRound className="size-3.5" />Membro</button>
            <button type="button" role="radio" aria-checked={activeSubject === 'club'} onClick={() => setSubject('club')} className={cn('inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition', activeSubject === 'club' ? 'bg-violet-500/15 text-violet-200' : 'text-zinc-500')}><Users className="size-3.5" />Clube</button>
          </div>
          {activeSubject === 'member' && personal && (
            <div className="mt-4"><MemberPicker members={data.members} selectedId={personal.profile.id} onSelect={onSelectMember} label="Cartão de" /></div>
          )}
          <label className="mt-4 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/6 bg-black/20 px-3.5 text-xs font-bold text-zinc-300">
            <span className="inline-flex items-center gap-2">{showRating ? <Eye className="size-4 text-violet-300" /> : <EyeOff className="size-4 text-zinc-500" />}Mostrar nota média</span>
            <input type="checkbox" checked={showRating} onChange={event => setShowRating(event.target.checked)} className="size-4 accent-violet-500" />
          </label>
          <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-zinc-500"><Lock className="mt-0.5 size-3.5 shrink-0" />Anotações do diário nunca entram no cartão.</p>
        </section>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
          <button type="button" onClick={() => void download()} disabled={busy !== null || !model.covers.length} className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-violet-600 px-4 text-sm font-extrabold text-white transition hover:bg-violet-500 disabled:opacity-50"><Download className="size-4" />{busy === 'download' ? 'Gerando…' : 'Baixar imagem (PNG)'}</button>
          <button type="button" onClick={() => void share()} disabled={busy !== null} className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-extrabold text-zinc-200 transition hover:bg-white/[0.07] disabled:opacity-50"><Share2 className="size-4" />{busy === 'share' ? 'Preparando…' : 'Compartilhar resumo'}</button>
        </div>
      </div>
    </div>
  );
}
