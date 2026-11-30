import type { Metadata } from 'next';
import { LEGAL_CONTACT, LegalPage } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Informativa privacy' };

/** Dati trattati: cosa, dove, perché e fino a quando. */
const DATA: readonly (readonly [string, string, string, string])[] = [
  [
    'Email e password (cifrata da Supabase); identità Google se la usi',
    'Server',
    "Accesso all'account",
    "Finché l'account esiste",
  ],
  [
    'Lezioni importate: testi, riassunti, sottotitoli, slide',
    'Server, catalogo comune; ognuno vede solo le lezioni che ha importato',
    'Generare schede e quiz',
    'Finché il servizio esiste',
  ],
  [
    'Schede generate dei libri e copertine',
    'Server, area privata',
    'Lettore e ripasso dei libri',
    'Finché cancelli il libro',
  ],
  [
    "Segnalazioni di errore, domande in coda, risposte d'esame da correggere",
    'Server, area privata',
    'Correzioni e risposte di Claude',
    "Finché le cancelli; le risposte d'esame al massimo 30 giorni",
  ],
  [
    'Progressi del ripasso',
    'Dispositivo; sul server solo una copia cifrata',
    'Ripasso e sincronizzazione tra dispositivi',
    'Finché li cancelli',
  ],
  [
    'Token di estensione e Claude Desktop',
    "Server, solo l'impronta",
    'Collegare estensione e Claude Desktop',
    'Fino alla scadenza o alla revoca',
  ],
  [
    'Registro di import e generazione (utente, lezione, data)',
    'Server',
    'Limiti di frequenza e sicurezza',
    '90 giorni',
  ],
  [
    "Chiave API dell'assistente, preferenze, copie offline",
    'Solo dispositivo',
    "Funzioni dell'app",
    'Finché le cancelli',
  ],
];

/** Informativa privacy (M8): pagina pubblica, statica. */
export default function PrivacyPage() {
  return (
    <LegalPage title="Informativa privacy" other={{ href: '/terms', label: "Termini d'uso" }}>
      <p>
        EpicFeed tiene sul server solo ciò che serve a farlo funzionare; i progressi di studio
        restano sul dispositivo o viaggiano cifrati con una chiave che il server non conosce.
      </p>
      <p>
        <strong>Titolare.</strong> Damian Tateo, contatto:{' '}
        <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>. Regolamento applicabile: GDPR (UE
        2016/679).
      </p>
      <div className="ef-legal-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Dato</th>
              <th scope="col">Dove</th>
              <th scope="col">Perché</th>
              <th scope="col">Fino a quando</th>
            </tr>
          </thead>
          <tbody>
            {DATA.map(([data, where, why, until]) => (
              <tr key={data}>
                <th scope="row">{data}</th>
                <td>{where}</td>
                <td>{why}</td>
                <td>{until}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <strong>Base giuridica.</strong> Esecuzione del servizio che chiedi (art. 6.1.b) e legittimo
        interesse alla sicurezza (art. 6.1.f) per i registri. Niente pubblicità, profilazione o
        analisi del traffico, niente cookie di terze parti: i cookie servono solo alla sessione e a
        ricordare cosa c&apos;è sul dispositivo.
      </p>
      <p>
        <strong>Fornitori.</strong> Supabase (database e accesso, Irlanda) e Vercel (hosting,
        funzioni a Dublino). Google solo se scegli <em>Continua con Google</em>. Gemini, Anthropic o
        OpenAI ricevono le tue domande solo se inserisci una tua chiave; Claude Desktop lavora con
        il tuo account Anthropic.
      </p>
      <p>
        <strong>Cancellazione.</strong> Da <em>Io › Account › Elimina account</em> cancelli in un
        passo l&apos;account e tutti i tuoi dati sul server e sul dispositivo. Le lezioni del
        catalogo comune restano, senza più legami con te.
      </p>
      <p>
        <strong>Diritti.</strong> Puoi chiedere accesso, copia, correzione o cancellazione dei tuoi
        dati scrivendo a <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>; rispondiamo entro
        30 giorni. Puoi anche rivolgerti al Garante per la protezione dei dati personali.
      </p>
    </LegalPage>
  );
}
