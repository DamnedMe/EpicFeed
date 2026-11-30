'use client';

import { useId, useState } from 'react';
import { deleteAccount } from '@/app/profile/actions';
import { DELETE_ACCOUNT_WORD, isDeleteConfirmed } from './confirmation';
import { wipeDevice } from './wipe-device';

/**
 * *Elimina account* in *Io* (M8): due passi, prima il pulsante e poi una
 * conferma che spiega cosa si perde e chiede di scrivere `ELIMINA`. Dopo la
 * cancellazione sul server pulisce il dispositivo e torna all'accesso.
 */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const result = await deleteAccount(text);
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    await wipeDevice();
    window.location.replace('/login?avviso=eliminato');
  };

  if (!open) {
    return (
      <button
        type="button"
        className="ef-row-link ef-danger"
        onClick={() => {
          setOpen(true);
        }}
      >
        <span>Elimina account</span>
      </button>
    );
  }

  return (
    <div className="ef-lib-confirm" role="group" aria-label="Elimina account">
      <p>
        <strong>Sei sicuro?</strong> L&apos;account e tutti i tuoi dati su EpicFeed spariscono per
        sempre: libri, segnalazioni, domande, risposte d&apos;esame, copia dei progressi e quello
        che c&apos;è su questo dispositivo. Non si può annullare.
      </p>
      <label htmlFor={inputId} className="ef-desk-mute">
        Scrivi {DELETE_ACCOUNT_WORD} per confermare
      </label>
      <input
        id={inputId}
        className="w-full rounded-md border border-border bg-surface px-3 py-2 text-text focus:outline-2 focus:outline-accent"
        autoComplete="off"
        autoCapitalize="characters"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      {error ? (
        <p role="alert" className="text-accent-text">
          {error}
        </p>
      ) : null}
      <div className="ef-seg">
        <button
          type="button"
          aria-pressed="true"
          disabled={busy || !isDeleteConfirmed(text)}
          onClick={() => void confirm()}
        >
          {busy ? 'Elimino…' : 'Elimina per sempre'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setText('');
            setError(null);
          }}
        >
          Annulla
        </button>
      </div>
    </div>
  );
}
