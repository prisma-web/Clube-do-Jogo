import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useGradualList } from '../../../apps/web/src/hooks/use-gradual-list';

const ROWS = Array.from({ length: 2000 }, (_, index) => index);

function List() {
  return (
    <ul>
      {useGradualList(ROWS, 24).map((row) => (
        <li key={row}>{row}</li>
      ))}
    </ul>
  );
}

function Page() {
  const [listed, setListed] = useState(false);
  return listed ? <List /> : <button onClick={() => setListed(true)}>Abrir a lista</button>;
}

createRoot(document.getElementById('root')!).render(<Page />);
