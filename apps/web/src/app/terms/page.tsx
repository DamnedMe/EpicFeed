import type { Metadata } from 'next';
import { LegalPage } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: "Termini d'uso" };

/** Termini d'uso (M8): pagina pubblica, statica. */
export default function TermsPage() {
  return (
    <LegalPage title="Termini d'uso" other={{ href: '/privacy', label: 'Informativa privacy' }}>
      <p>
        EpicFeed è uno strumento di studio personale e gratuito, a uso degli studenti invitati, e
        non è affiliato a Epicode.
      </p>
      <ol>
        <li>
          <strong>Chi lo gestisce.</strong> EpicFeed è un progetto personale di Damian Tateo,
          studente Epicode. Il codice è pubblico con licenza MIT.
        </li>
        <li>
          <strong>Chi può usarlo.</strong> Solo chi è stato invitato con la propria email.
          L&apos;accesso è personale: non condividere password, codici o token.
        </li>
        <li>
          <strong>Materiale Epicode.</strong> Puoi importare solo lezioni a cui hai accesso con il
          tuo account Epicode, per studiarle tu. EpicFeed non scarica i video e non scrive nulla sul
          portale. Rispetta i termini d&apos;uso di Epicode: il materiale resta di Epicode e non va
          ridistribuito.
        </li>
        <li>
          <strong>Libri.</strong> Puoi caricare solo PDF o EPUB senza DRM che possiedi legalmente.
          Il testo del libro resta sul tuo computer; sul server vanno titolo, copertina e le schede
          generate, visibili solo a te.
        </li>
        <li>
          <strong>Contenuti generati.</strong> Schede, quiz e risposte sono generati da modelli di
          intelligenza artificiale e possono contenere errori. Verificali sul materiale originale e
          usa <em>Segnala errore</em>. Non sostituiscono le lezioni né l&apos;esame.
        </li>
        <li>
          <strong>Assistente con chiave tua.</strong> Se inserisci una chiave API di Gemini, Claude
          o OpenAI, le domande vanno direttamente dal tuo browser al fornitore scelto, con i suoi
          termini e i suoi costi.
        </li>
        <li>
          <strong>Uso corretto.</strong> Niente tentativi di accedere ai dati di altri, di aggirare
          i limiti o di sovraccaricare il servizio o il portale. Un uso scorretto porta alla
          chiusura dell&apos;accesso.
        </li>
        <li>
          <strong>Nessuna garanzia.</strong> Il servizio è offerto così com&apos;è, senza garanzia
          di disponibilità o di conservazione dei dati: tieni sempre la tua copia dei progressi. Nei
          limiti di legge, il gestore non risponde di danni dovuti all&apos;uso dell&apos;app.
        </li>
        <li>
          <strong>Chiusura dell&apos;account.</strong> Puoi eliminare l&apos;account quando vuoi da{' '}
          <em>Io › Account › Elimina account</em>: i tuoi dati spariscono dal server e dal
          dispositivo.
        </li>
        <li>
          <strong>Modifiche.</strong> I termini possono cambiare; le modifiche importanti si
          annunciano nell&apos;app. La data in cima indica l&apos;ultima versione.
        </li>
      </ol>
    </LegalPage>
  );
}
