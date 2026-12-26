import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stars } from '../../../apps/web/src/components/diary/stars';

const ROWS = Array.from({ length: 400 }, (_, index) => index);

function Page() {
  const [listed, setListed] = useState(false);
  const [rating, setRating] = useState(9);
  return (
    <main>
      <div data-testid="card" style={{ width: 200, display: 'flex' }}>
        <Stars rating={rating} size="sm" />
      </div>
      <button onClick={() => setRating(2)}>Uma estrela</button>
      <button onClick={() => setListed(true)}>Abrir a lista</button>
      <ul>
        {listed &&
          ROWS.map((row) => (
            <li key={row} style={{ contentVisibility: 'auto', containIntrinsicBlockSize: 40, display: 'flex' }}>
              <Stars rating={(row % 10) + 1} size="sm" />
            </li>
          ))}
      </ul>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Page />);
