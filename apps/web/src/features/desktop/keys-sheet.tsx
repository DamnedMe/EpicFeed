'use client';

import { Sheet } from '../feed/sheets';
import { FEED_KEYS } from '../feed/keys';

/**
 * Elenco dei tasti del feed (tasto `?`), al posto della spiegazione dei
 * gesti quando si studia dal computer (M9).
 *
 * @param props.onClose - Chiude il foglio.
 */
export function KeysSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Tasti" subtitle="Dal computer si studia senza mouse" onClose={onClose}>
      <dl className="ef-keys">
        {FEED_KEYS.map((item) => (
          <div key={item.label}>
            <dt>
              {item.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dt>
            <dd>{item.label}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
