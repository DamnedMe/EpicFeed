'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Durata dello scorrimento quando il contenuto della scheda si sposta. */
const GLIDE_MS = 320;

/**
 * Le animazioni sono spente dal sistema o dalle preferenze dell'app
 * (`data-motion="off"` sul contenitore del feed)?
 *
 * @param element - Elemento dentro il feed.
 * @returns `true` se non si deve animare.
 */
function motionOff(element: Element): boolean {
  if (element.closest('[data-motion="off"]')) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Scorrimento fluido della scheda quando compare qualcosa sotto (una nuova
 * battuta, la spiegazione di una risposta): il contenuto è centrato in
 * verticale, quindi ogni aggiunta sposta in su ciò che c'era già. Invece di
 * saltare, gli elementi partono dalla posizione di prima e scivolano nella
 * nuova (tecnica FLIP); se la scheda è più alta dello schermo, scorre
 * dolcemente fino in fondo per mostrare la novità.
 *
 * Gira dopo ogni render, prima che il browser disegni: confronta la
 * posizione di ogni figlio diretto con quella del render precedente.
 *
 * @param ref - Contenitore della scheda (`.ef-stage`).
 */
export function useSmoothStage(ref: RefObject<HTMLElement | null>): void {
  const tops = useRef(new WeakMap<Element, number>());
  const height = useRef(0);

  useLayoutEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const previous = tops.current;
    const grew = height.current > 0 && stage.scrollHeight > height.current;
    const animate = !motionOff(stage);
    const moved: HTMLElement[] = [];

    for (const child of Array.from(stage.children)) {
      if (!(child instanceof HTMLElement)) continue;
      // offsetTop non risente delle trasformazioni in corso: è la posizione di arrivo.
      const top = child.offsetTop;
      const before = previous.get(child);
      previous.set(child, top);
      if (!animate || before === undefined || before === top) continue;
      child.style.transition = 'none';
      child.style.transform = `translateY(${String(before - top)}px)`;
      moved.push(child);
    }
    height.current = stage.scrollHeight;
    if (moved.length === 0 && !grew) return;

    // Nessuna cancellazione al render successivo: un elemento resterebbe spostato.
    requestAnimationFrame(() => {
      for (const child of moved) {
        child.style.transition = `transform ${String(GLIDE_MS)}ms cubic-bezier(0.2, 0.8, 0.2, 1)`;
        child.style.transform = '';
      }
      if (grew && stage.scrollHeight > stage.clientHeight) {
        stage.scrollTo({ top: stage.scrollHeight, behavior: animate ? 'smooth' : 'auto' });
      }
    });
  });
}
