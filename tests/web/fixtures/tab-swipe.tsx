import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HorizontalScroller } from '../../../apps/web/src/components/ui/horizontal-scroller';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../../apps/web/src/components/ui/menu';
import { Popover, PopoverContent, PopoverTrigger } from '../../../apps/web/src/components/ui/popover';
import { TabBar } from '../../../apps/web/src/components/ui/segmented';
import { RowSelect } from '../../../apps/web/src/components/ui/select';
import { TabPanel } from '../../../apps/web/src/components/ui/tab-swipe';

const TABS = ['um', 'dois', 'três'] as const;
type Tab = (typeof TABS)[number];

function Page() {
  const [tab, setTab] = useState<Tab>('dois');
  const [clicks, setClicks] = useState(0);
  const [order, setOrder] = useState('a');
  const count = () => setClicks((value) => value + 1);
  return (
    <main>
      <output data-testid="clicks">{clicks}</output>
      <TabBar id="t" label="Abas" value={tab} onChange={setTab} options={TABS.map((value) => ({ value, label: value }))} />
      <TabPanel id="t" tabs={TABS} value={tab}>
        {(shown) => (
          <>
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
          </>
        )}
      </TabPanel>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);
