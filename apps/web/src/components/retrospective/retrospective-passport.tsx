'use client';

import { useMemo, useState } from 'react';
import { Download, Share2, Users } from 'lucide-react';
import {
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
  type RetrospectivePassportModel,
  type RetrospectivePassportSubject,
  buildRetrospectivePassportModel,
  retrospectiveCopy,
} from '@clube-do-jogo/domain';
import { useAppPick } from '@/components/app-provider';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { initials } from '@/lib/utils';
import { CoverImage, MemberPicker } from './retrospective-shared';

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

function readPalette(): PassportPalette {
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const read = (token: string) => {
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  const palette = {
    background: read('--bg'),
    surface: read('--bg-2'),
    foreground: read('--label'),
    muted: read('--label-2'),
    accent: read('--accent-text'),
    font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
  };
  probe.remove();
  return palette;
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

function drawPassport(canvas: HTMLCanvasElement, model: RetrospectivePassportModel, palette: PassportPalette, avatar: HTMLImageElement | null, covers: Array<HTMLImageElement | null>) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas indisponível neste navegador.');
  const font = (weight: number, size: number) => `${weight} ${size}px ${palette.font}`;
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  context.fillStyle = palette.background;
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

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
    context.font = font(700, 48);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(model.isClub ? 'CJ' : initials(model.title), avatarX + avatarSize / 2, avatarY + avatarSize / 2);
  }
  context.restore();

  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = palette.foreground;
  context.font = font(700, 64);
  context.fillText(wrapLines(context, model.title, 760, 1)[0], 248, 164);
  context.fillStyle = palette.muted;
  context.font = font(400, 30);
  context.fillText(wrapLines(context, model.subtitle, 760, 1)[0], 248, 214);

  const columns = 3;
  const gap = 28;
  const gridTop = 300;
  const statsTop = CANVAS_HEIGHT - 200;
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
      context.font = font(600, 30);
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
    context.fillStyle = palette.foreground;
    context.font = font(700, 48);
    context.fillText(wrapLines(context, stat.value, statWidth, 1)[0], x, statsTop + 64);
    context.fillStyle = palette.muted;
    context.font = font(400, 24);
    context.fillText(wrapLines(context, stat.label, statWidth, 1)[0], x, statsTop + 102);
  });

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

async function renderPassportPng(model: RetrospectivePassportModel): Promise<Blob> {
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
    notify(retrospectiveCopy.passportSummaryCopied);
  } catch {
    notify(retrospectiveCopy.passportShareFailed);
  }
}

function PassportPreview({ model }: { model: RetrospectivePassportModel }) {
  return (
    <div className="mx-auto flex aspect-[4/5] w-full max-w-md flex-col rounded-card bg-bg p-5 shadow-[inset_0_0_0_1px_var(--separator)] sm:p-6">
      <div className="flex items-center gap-3.5">
        {model.isClub
          ? <span className="grid size-12 shrink-0 place-items-center rounded-full bg-bg-2 text-accent-text"><Users className="size-5" /></span>
          : <Avatar src={model.avatarUrl} crop={model.avatarCrop} name={model.title} className="size-12 text-base" />}
        <div className="min-w-0">
          <strong className="block truncate text-title2 text-label">{model.title}</strong>
          <span className="block text-footnote text-label-2">{model.subtitle}</span>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3 content-center justify-center gap-2.5 py-3">
        {model.covers.map(cover => <span key={cover.title} className="block aspect-[3/4] overflow-hidden rounded-lg bg-bg-2"><CoverImage src={cover.url} sizes="130px" alt={cover.title} gameId={cover.gameId} /></span>)}
      </div>
      <div className="flex flex-wrap justify-between gap-x-1.5 gap-y-2">
        {model.stats.map(stat => (
          <div key={stat.label}>
            <strong className="tabular block text-headline text-label">{stat.value}</strong>
            <span className="block text-caption2 text-label-2">{stat.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RetrospectivePassport({ data, personal, scale, onSelectMember }: RetrospectivePassportProps) {
  const { notify } = useAppPick("notify");
  const [subject, setSubject] = useState<RetrospectivePassportSubject>(personal ? 'member' : 'club');
  const [showRating, setShowRating] = useState(true);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const activeSubject = personal ? subject : 'club';
  const model = useMemo(() => buildRetrospectivePassportModel(data, personal, activeSubject, showRating, scale), [activeSubject, data, personal, scale, showRating]);

  async function download() {
    setBusy('download');
    try {
      downloadBlob(await renderPassportPng(model), model.fileName);
    } catch {
      notify(retrospectiveCopy.passportImageFailed);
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
          ? { title: retrospectiveCopy.passportTitle(data.year), text: model.shareText, files: [file] }
          : { title: retrospectiveCopy.passportTitle(data.year), text: model.shareText };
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
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <PassportPreview model={model} />
      <div className="space-y-4">
        <section className="card space-y-4 p-4 sm:p-5">
          <Segmented
            label={retrospectiveCopy.passportOf}
            className="flex w-full"
            value={activeSubject}
            onChange={setSubject}
            options={[...(personal ? [{ value: 'member' as const, label: retrospectiveCopy.passportMember }] : []), { value: 'club' as const, label: retrospectiveCopy.club }]}
          />
          {activeSubject === 'member' && personal && <MemberPicker members={data.members} selectedId={personal.profile.id} onSelect={onSelectMember} label={retrospectiveCopy.passportOf} />}
          <div className="flex min-h-11 items-center justify-between gap-3 text-body text-label">
            {retrospectiveCopy.passportShowRating}
            <Switch checked={showRating} onCheckedChange={setShowRating} label={retrospectiveCopy.passportShowRating} />
          </div>
          <p className="text-footnote text-label-2">{retrospectiveCopy.passportPrivacy}</p>
        </section>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
          <Button onClick={() => void download()} disabled={busy !== null || !model.covers.length} loading={busy === 'download'}><Download aria-hidden />{retrospectiveCopy.passportDownload}</Button>
          <Button variant="gray" onClick={() => void share()} disabled={busy !== null} loading={busy === 'share'}><Share2 aria-hidden />{retrospectiveCopy.passportShare}</Button>
        </div>
      </div>
    </div>
  );
}
