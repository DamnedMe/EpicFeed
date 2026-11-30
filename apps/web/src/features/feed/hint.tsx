/**
 * Invito in fondo alla scheda, in due forme: per il tocco sul telefono e per
 * la tastiera in modalità desktop (M9). Le due righe sono nel markup e il CSS
 * (`.ef-desk`) mostra quella giusta, così il server disegna la pagina senza
 * sapere che schermo c'è.
 *
 * @param props.touch - Invito per il tocco.
 * @param props.keys - Invito per la tastiera.
 */
export function Hint({ touch, keys }: { touch: string; keys: string }) {
  return (
    <>
      <span className="ef-hint ef-touch-only">{touch}</span>
      <span className="ef-hint ef-keys-only">{keys}</span>
    </>
  );
}
