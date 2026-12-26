import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ImageViewer } from '../../../apps/web/src/components/image-viewer';
import { Grip, SortableItem, SortableList } from '../../../apps/web/src/components/ui/sortable';

const NAMES: Record<string, string> = { a: 'Hades', b: 'Celeste', c: 'Tunic', d: 'Outer Wilds' };
const COLORS = ['#c33', '#3a3', '#33c'];
const IMAGES = COLORS.map((fill) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="${fill}"/></svg>`)}`);

function Page() {
  const [order, setOrder] = useState(['a', 'b', 'c', 'd']);
  const [saves, setSaves] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [events, setEvents] = useState<string[]>([]);
  const log = (event: string) => setEvents((list) => [...list, event]);
  return (
    <main>
      <output data-testid="order">{order.join('')}</output>
      <output data-testid="saves">{saves.join(',')}</output>
      <SortableList
        items={order}
        nameOf={(id) => NAMES[id]}
        onCommit={(next, move) => {
          setOrder(next);
          setSaves((list) => [...list, `${move.id}:${move.from}>${move.to}`]);
        }}
      >
        {(id) => (
          <SortableItem key={id} id={id} className="row">
            {(handle) => (
              <>
                <span>{NAMES[id]}</span>
                <Grip label={`Mover ${NAMES[id]}`} handle={handle} />
              </>
            )}
          </SortableItem>
        )}
      </SortableList>

      <output data-testid="viewer-events">{events.join(',')}</output>
      {IMAGES.map((src, i) => (
        <button key={src} type="button" aria-label={`Abrir imagem ${i + 1}`} onClick={() => { setIndex(i); setOpen(true); }}>
          <img src={src} alt="" width={80} height={45} />
        </button>
      ))}
      <ImageViewer
        title="Hades"
        images={IMAGES}
        open={open}
        onOpenChange={(next) => { setOpen(next); log(next ? 'open' : 'close'); }}
        activeIndex={index}
        onActiveIndexChange={(next) => { setIndex(next); log(`view:${next}`); }}
        captions={['Primeira', null, 'Terceira']}
        action={{ label: 'Escrever sobre isto', icon: null, onSelect: (i) => log(`action:${i}`) }}
        onClosed={() => log('closed')}
      />
    </main>
  );
}

function LongPage({ rows }: { rows: number }) {
  const [order, setOrder] = useState(() => Array.from({ length: rows }, (_, n) => `Jogo ${n + 1}`));
  const [saves, setSaves] = useState<string[]>([]);
  return (
    <main>
      <output data-testid="saves">{saves.join(',')}</output>
      <SortableList
        nearOnly
        items={order}
        nameOf={(id) => id}
        onCommit={(next, move) => {
          setOrder(next);
          setSaves((list) => [...list, `${move.id}:${move.from}>${move.to}`]);
        }}
      >
        {(id) => (
          <SortableItem key={id} id={id} className="row">
            {(handle) => (
              <>
                <span>{id}</span>
                <Grip label={`Mover ${id}`} handle={handle} />
              </>
            )}
          </SortableItem>
        )}
      </SortableList>
    </main>
  );
}

const root = document.getElementById('root')!;
const rows = Number(root.dataset.rows);
createRoot(root).render(rows ? <LongPage rows={rows} /> : <Page />);
