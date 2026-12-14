/** Renders text with {{blanks}} highlighted. Text is always rendered escaped (React). */
export function Blanks({ text }: { text: string }) {
  const parts = text.split(/(\{\{[^}]*\}\})/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\{\{[^}]*\}\}$/.test(p) ? (
          <mark key={i} className="blank" title="Fill this in from the manuscript">{p.slice(2, -2)}</mark>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}
