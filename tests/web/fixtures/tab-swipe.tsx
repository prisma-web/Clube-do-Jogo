import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { HorizontalScroller } from '../../../apps/web/src/components/ui/horizontal-scroller';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../../apps/web/src/components/ui/menu';
import { Popover, PopoverContent, PopoverTrigger } from '../../../apps/web/src/components/ui/popover';
import { TabBar } from '../../../apps/web/src/components/ui/segmented';
import { RowSelect } from '../../../apps/web/src/components/ui/select';
import { TabPanel } from '../../../apps/web/src/components/ui/tab-swipe';
import { useTabParam } from '../../../apps/web/src/components/ui/use-tab-param';
import { emitUrlChange } from '../../../apps/web/src/hooks/use-url-state';
import { installScrollRestoration } from '../../../apps/web/src/lib/scroll-restoration';

const TABS = ['um', 'dois', 'três'] as const;
type Tab = (typeof TABS)[number];

function Controls({ count }: { count: () => void }) {
  const [order, setOrder] = useState('a');
  return (
    <div className="controls">
      <Menu>
        <MenuTrigger data-testid="menu">Opções</MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={count}>Item</MenuItem>
        </MenuContent>
      </Menu>
      <Popover>
        <PopoverTrigger data-testid="popover">Selo</PopoverTrigger>
        <PopoverContent>Texto</PopoverContent>
      </Popover>
      <RowSelect
        label="Ordem"
        value={order}
        onValueChange={setOrder}
        options={[
          { value: 'a', label: 'Recentes' },
          { value: 'b', label: 'Nome' },
        ]}
      />
      <button data-testid="button" onClick={count}>
        Botão
      </button>
      <a data-testid="link" href="#destino" onClick={count}>
        Link
      </a>
      <article data-testid="card" onClick={count}>
        Cartão
      </article>
      <HorizontalScroller label="Lista">
        {Array.from({ length: 12 }, (_, index) => (
          <button key={index} data-testid={`item-${index}`} onClick={count} style={{ flex: '0 0 120px' }}>
            {index}
          </button>
        ))}
      </HorizontalScroller>
    </div>
  );
}

const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener);
  window.addEventListener('clube-do-jogo:url-change', listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener('clube-do-jogo:url-change', listener);
  };
};

Object.assign(window, {
  openPage: (href: string) => {
    window.history.pushState(null, '', href);
    emitUrlChange();
  },
});

function Tabs() {
  const [tab, setTab] = useTabParam<Tab>('aba', TABS, 'dois');
  const [clicks, setClicks] = useState(0);
  const count = () => setClicks((value) => value + 1);
  return (
    <div className="page">
      <output data-testid="clicks">{clicks}</output>
      <TabBar id="t" label="Abas" value={tab} onChange={setTab} options={TABS.map((value) => ({ value, label: value }))} className="bar" />
      <TabPanel id="t" tabs={TABS} value={tab} onChange={setTab} className="panel">
        {(shown) => (
          <>
            <Controls count={count} />
            <div data-testid={`content-${shown}`} style={{ height: { um: 2400, dois: 40, três: 1200 }[shown] }} />
          </>
        )}
      </TabPanel>
    </div>
  );
}

function App() {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname);
  return <main>{path === '/c' ? <Tabs /> : <h1>Outra página</h1>}</main>;
}

installScrollRestoration();
createRoot(document.getElementById('root')!).render(<App />);
