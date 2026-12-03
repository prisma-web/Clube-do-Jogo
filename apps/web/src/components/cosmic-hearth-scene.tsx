const embers = [
  { x: '-34px', delay: '-1.8s', drift: '-16px' },
  { x: '-24px', delay: '-3.7s', drift: '12px' },
  { x: '-13px', delay: '-.5s', drift: '-9px' },
  { x: '-3px', delay: '-4.2s', drift: '18px' },
  { x: '8px', delay: '-2.6s', drift: '-14px' },
  { x: '20px', delay: '-1.1s', drift: '11px' },
  { x: '31px', delay: '-5.2s', drift: '20px' },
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
              '--ember-drift': ember.drift,
            } as React.CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}
