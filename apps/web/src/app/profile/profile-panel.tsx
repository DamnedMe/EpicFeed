'use client';

import { SESSION_MINUTES } from '@epicfeed/feed';
import type { AccentName, ThemePreference } from '@epicfeed/ui';
import { accents } from '@epicfeed/ui';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useDesktopLayout } from '@/features/desktop/layout';
import { preferences, savedCards, stats, useLocalValue } from '@/features/feed/local-state';
import type { Preferences } from '@/features/feed/storage';
import { saveAppearance } from './actions';

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: 'Scuro' },
  { value: 'light', label: 'Chiaro' },
  { value: 'auto', label: 'Auto' },
];

type Toggle = keyof Pick<Preferences, 'points' | 'vibration' | 'animations' | 'autoAdvance'>;
const TOGGLES: { key: Toggle; label: string; hint: string }[] = [
  { key: 'points', label: 'Punti e serie', hint: 'Punti per parole indovinate e risposte giuste' },
  { key: 'vibration', label: 'Vibrazione', hint: 'Una breve vibrazione quando guadagni punti' },
  {
    key: 'animations',
    label: 'Animazioni',
    hint: 'Spente da sole se il sistema chiede di ridurle',
  },
  {
    key: 'autoAdvance',
    label: 'Avanzamento automatico',
    hint: 'Le battute scorrono alla velocità di lettura',
  },
];

/** Disposizione (M9): automatica dallo schermo, oppure forzata. */
const LAYOUTS: readonly { value: Preferences['layout']; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'phone', label: 'Telefono' },
  { value: 'desktop', label: 'Desktop' },
];

/** Scelta tra italiano e inglese. */
function LanguageChoice({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: 'it' | 'en';
  onChange: (value: 'it' | 'en') => void;
}) {
  return (
    <div className="ef-toggle">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <div className="ef-seg" role="group" aria-label={label}>
        <button
          type="button"
          aria-pressed={value === 'it'}
          onClick={() => {
            onChange('it');
          }}
        >
          IT
        </button>
        <button
          type="button"
          aria-pressed={value === 'en'}
          onClick={() => {
            onChange('en');
          }}
        >
          EN
        </button>
      </div>
    </div>
  );
}

/** Pannello interattivo di *Io*: le scelte valgono subito, senza ricaricare. */
export function ProfilePanel({ theme, accent }: { theme: ThemePreference; accent: AccentName }) {
  const prefs = useLocalValue(preferences);
  const desktop = useDesktopLayout();
  const saved = useLocalValue(savedCards);
  const totals = useLocalValue(stats);
  const [appearance, setAppearance] = useState({ theme, accent });
  const [, startTransition] = useTransition();

  const choose = (kind: 'theme' | 'accent', value: string) => {
    // Subito sulla pagina, poi nel cookie per i prossimi caricamenti.
    document.documentElement.setAttribute(`data-${kind}`, value);
    setAppearance((previous) => ({ ...previous, [kind]: value }));
    startTransition(() => saveAppearance(kind, value));
  };
  const setPreference = (patch: Partial<Preferences>) => {
    preferences.set((previous) => ({ ...previous, ...patch }));
  };

  return (
    <>
      <section className="ef-section" aria-labelledby="profile-look">
        <h2 id="profile-look">Aspetto</h2>
        <div className="ef-panel">
          <div className="ef-seg" role="group" aria-label="Tema">
            {THEMES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={appearance.theme === option.value}
                onClick={() => {
                  choose('theme', option.value);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="ef-seg" role="group" aria-label="Accento">
            {(Object.keys(accents) as AccentName[]).map((name) => (
              <button
                key={name}
                type="button"
                className="ef-swatch"
                data-accent={name}
                aria-pressed={appearance.accent === name}
                aria-label={accents[name].label}
                title={accents[name].label}
                onClick={() => {
                  choose('accent', name);
                }}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="ef-section" aria-labelledby="profile-study">
        <h2 id="profile-study">Studio</h2>
        <div className="ef-panel">
          <LanguageChoice
            label="Lingua di studio"
            hint="Schede; ognuna si cambia anche con IT/EN"
            value={prefs.language}
            onChange={(language) => {
              setPreference({ language });
            }}
          />
          <LanguageChoice
            label="Lingua delle domande"
            hint="L'esame è in inglese: allenati a rispondere così"
            value={prefs.quizLanguage}
            onChange={(quizLanguage) => {
              setPreference({ quizLanguage });
            }}
          />
          {TOGGLES.map((toggle) => (
            <div key={toggle.key} className="ef-toggle">
              <span id={`profile-${toggle.key}`}>
                {toggle.label}
                <small>{toggle.hint}</small>
              </span>
              <button
                type="button"
                role="switch"
                className="ef-switch"
                aria-checked={prefs[toggle.key]}
                aria-labelledby={`profile-${toggle.key}`}
                onClick={() => {
                  setPreference({ [toggle.key]: !prefs[toggle.key] });
                }}
              />
            </div>
          ))}
          <div className="ef-toggle ef-toggle-stack">
            <span>
              Durata della sessione
              <small>Minuti di studio prima del riepilogo; 20 come un pomodoro</small>
            </span>
            <div className="ef-seg" role="group" aria-label="Durata della sessione in minuti">
              {SESSION_MINUTES.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  aria-pressed={prefs.sessionMinutes === minutes}
                  aria-label={`${String(minutes)} minuti`}
                  onClick={() => {
                    setPreference({ sessionMinutes: minutes });
                  }}
                >
                  {minutes}
                </button>
              ))}
            </div>
          </div>
          <div className="ef-toggle ef-toggle-stack">
            <span>
              Disposizione
              <small>Desktop: pannelli ai lati e tasti al posto dei gesti</small>
            </span>
            <div className="ef-seg" role="group" aria-label="Disposizione">
              {LAYOUTS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={prefs.layout === option.value}
                  onClick={() => {
                    setPreference({ layout: option.value });
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <Link className="ef-row-link" href="/?gesti=1">
            {desktop ? 'Rivedi i tasti' : 'Rivedi i gesti'}
            <small>→</small>
          </Link>
        </div>
      </section>

      <section className="ef-section" aria-labelledby="profile-mine">
        <h2 id="profile-mine">I tuoi dati sul dispositivo</h2>
        <div className="ef-panel">
          <Link className="ef-row-link" href="/profile/saved">
            Salvati
            <small>{saved.length}</small>
          </Link>
          <Link className="ef-row-link" href="/profile/reports">
            Le mie segnalazioni
            <small>→</small>
          </Link>
          <div className="ef-row-link">
            Punti totali
            <small>{totals.points}</small>
          </div>
          <div className="ef-row-link">
            Serie migliore
            <small>{totals.bestStreak}</small>
          </div>
          <div className="ef-row-link">
            Sessioni completate
            <small>{totals.sessions}</small>
          </div>
        </div>
      </section>

      <section className="ef-section" aria-labelledby="profile-content">
        <h2 id="profile-content">Contenuti</h2>
        <div className="ef-panel">
          <Link className="ef-row-link" href="/lessons">
            Le mie lezioni
            <small>→</small>
          </Link>
          <Link className="ef-row-link" href="/extension">
            Estensione
            <small>→</small>
          </Link>
          <Link className="ef-row-link" href="/profile/assistant">
            Assistente
            <small>→</small>
          </Link>
          <Link className="ef-row-link" href="/profile/questions">
            Le mie domande
            <small>→</small>
          </Link>
          <Link className="ef-row-link" href="/claude-desktop">
            Claude Desktop
            <small>→</small>
          </Link>
        </div>
      </section>
    </>
  );
}
