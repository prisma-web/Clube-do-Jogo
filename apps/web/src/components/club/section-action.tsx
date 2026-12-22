export function SectionAction({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hit -mr-2 shrink-0 rounded-button px-2 py-1 text-subhead font-medium text-label-2 transition-colors hover:text-label"
    >
      {children}
    </button>
  );
}
