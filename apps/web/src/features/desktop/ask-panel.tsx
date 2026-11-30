'use client';

import { useMemo } from 'react';
import { AskConversation } from '../assistant/ask-sheet';
import { entryContext } from '../assistant/context';
import { QueueForm } from '../assistant/queue-form';
import type { FeedEntry, SubjectFeed } from '../feed/model';
import type { StudyLanguage } from '@epicfeed/feed';

/** Id del campo della domanda nel pannello: il tasto `C` ci porta il cursore. */
export const ASK_PANEL_INPUT = 'ask-panel-question';

/**
 * Pannello destro della modalità desktop (M9): *Chiedi a Claude* sempre
 * aperto sulla scheda visibile. Cambiando scheda la conversazione riparte,
 * perché il contesto è un altro.
 *
 * @param props.feed - Materia.
 * @param props.entry - Scheda o domanda visibile.
 * @param props.language - Lingua della scheda.
 */
export function AskPanel({
  feed,
  entry,
  language,
}: {
  feed: SubjectFeed;
  entry: FeedEntry | undefined;
  language: StudyLanguage;
}) {
  const context = useMemo(() => (entry ? entryContext(feed, entry) : null), [feed, entry]);
  return (
    <aside className="ef-desk-ask" aria-label="Chiedi a Claude">
      <h2 className="ef-desk-label">Chiedi a Claude</h2>
      {entry && context ? (
        <>
          <p className="ef-desk-mute">
            {entry.type === 'card' ? entry.card.title[language] : entry.lessonTitle}
          </p>
          <AskConversation
            key={entry.key}
            context={context}
            language={language}
            inputId={ASK_PANEL_INPUT}
            withoutKey={<QueueForm subjectId={feed.subjectId} entry={entry} language={language} />}
            intro="Fai una domanda su questa scheda: la risposta parte dalla scheda e dai concetti della lezione."
            source="con la scheda della lezione"
          />
        </>
      ) : null}
    </aside>
  );
}

/**
 * Porta il cursore nel campo della domanda del pannello: quello della
 * conversazione, oppure quello della coda per Claude Desktop senza chiave.
 */
export function focusAskPanel(): void {
  const field =
    document.getElementById(ASK_PANEL_INPUT) ??
    document.querySelector<HTMLElement>('.ef-desk-ask textarea');
  field?.focus();
}
