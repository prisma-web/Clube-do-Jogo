const embers = [
  { x: '-34px', delay: '-1.8s' },
  { x: '-24px', delay: '-3.7s' },
  { x: '-13px', delay: '-.5s' },
  { x: '-3px', delay: '-4.2s' },
  { x: '8px', delay: '-2.6s' },
  { x: '20px', delay: '-1.1s' },
  { x: '31px', delay: '-5.2s' },
] as const;

export function CosmicHearthScene() {
  return (
    <div className="hearth-scene pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <span className="hearth-passing-planet" />
      <div className="hearth-fire">
        <span className="hearth-fire-glow" />
        <span className="hearth-log hearth-log-a" />
        <span className="hearth-log hearth-log-b" />
        <span className="hearth-flame hearth-flame-back" />
        <span className="hearth-flame hearth-flame-main" />
        <span className="hearth-flame hearth-flame-front" />
        <span className="hearth-smoke" />
        {embers.map((ember, index) => (
          <i
            key={index}
            className="hearth-ember"
            style={{
              '--ember-x': ember.x,
              '--ember-delay': ember.delay,
            } as React.CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}
