'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';

type YouTubeState = 0 | 1 | 2 | 3 | 5;

/** Without a message from the player this long after the frame loads, YouTube is not answering. */
const SILENCE_MS = 6000;
/** A frame that never even loads (blocked network) gives up after this. */
const LOAD_LIMIT_MS = 15000;

/**
 * The YouTube player (embed with the JS API). `onUnavailable` is called once when the player does
 * not answer (no message within ~6 s of loading, or no load at all) or reports an error (`onError`:
 * removed, private or not embeddable video), so the caller can leave the black stage.
 */
export function FloatingTrailer({ src, title, onUnavailable }: { src: string; title: string; onUnavailable?: () => void }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const frameId = useId().replace(/:/g, '');
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [floating, setFloating] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // O documento do iframe é branco até o player chegar: fica invisível (palco preto) até carregar.
  const [loaded, setLoaded] = useState(false);
  const answered = useRef(false);
  // Shown once the player itself answers: a blocked or failed frame (a white error page) never shows.
  const [ready, setReady] = useState(false);
  const failRef = useRef(onUnavailable);
  useEffect(() => {
    failRef.current = onUnavailable;
  });
  const reported = useRef(false);
  const fail = useCallback(() => {
    if (reported.current) return;
    reported.current = true;
    failRef.current?.();
  }, []);

  function sendCommand(func: 'pauseVideo' | 'addEventListener', args: string[] = []) {
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: frameId }), '*');
  }

  useEffect(() => {
    const timer = window.setTimeout(() => !answered.current && fail(), LOAD_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [fail]);

  useEffect(() => {
    if (!loaded) return;
    const timer = window.setTimeout(() => !answered.current && fail(), SILENCE_MS);
    return () => window.clearTimeout(timer);
  }, [fail, loaded]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (!event.origin.includes('youtube.com') && !event.origin.includes('youtube-nocookie.com')) return;
      answered.current = true;
      setReady(true);
      const payload = typeof event.data === 'string' ? (() => {
        try { return JSON.parse(event.data); } catch { return null; }
      })() : event.data;
      if (payload?.event === 'onError') {
        fail();
        return;
      }
      if (payload?.event !== 'onStateChange') return;
      const state = payload.info as YouTubeState;
      if (state === 1) {
        setStarted(true);
        setPlaying(true);
        setDismissed(false);
      } else if (state === 0 || state === 2) {
        setPlaying(false);
        setFloating(false);
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [fail]);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor || !started) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.85) setFloating(false);
      else if (playing && !dismissed) setFloating(true);
    }, { threshold: [0, 0.85] });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [dismissed, playing, started]);

  function handleFrameLoad() {
    setLoaded(true);
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: frameId, channel: 'widget' }), '*');
    sendCommand('addEventListener', ['onStateChange']);
    sendCommand('addEventListener', ['onError']);
  }

  function restoreTrailer() {
    setFloating(false);
    anchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function closeTrailer() {
    sendCommand('pauseVideo');
    setPlaying(false);
    setFloating(false);
    setDismissed(true);
  }

  return (
    <div ref={anchorRef} className="relative aspect-video">
      <div className={`overflow-hidden bg-[rgb(0_0_0)] ${floating ? 'fixed left-1/2 top-[calc(3.5rem+env(safe-area-inset-top)+0.75rem)] z-[70] aspect-video w-[min(92vw,380px)] -translate-x-1/2 rounded-card shadow-[var(--glass-shadow-lg)] min-[900px]:left-auto min-[900px]:right-6 min-[900px]:top-6 min-[900px]:translate-x-0' : 'absolute inset-0'}`}>
        {!ready && <span role="status" className="absolute inset-0 grid place-items-center text-subhead text-[rgb(255_255_255/0.7)]">Abrindo o trailer…</span>}
        <iframe ref={frameRef} id={frameId} src={src} title={title} onLoad={handleFrameLoad} className={`size-full transition-opacity duration-300 ${loaded && ready ? 'opacity-100' : 'opacity-0'}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        {floating && <div className="absolute right-2 top-2 flex gap-2"><button type="button" onClick={restoreTrailer} aria-label="Voltar ao trailer" title="Voltar ao trailer" className="hit glass grid size-8 place-items-center rounded-full text-label"><Maximize2 className="size-4" /></button><button type="button" onClick={closeTrailer} aria-label="Fechar trailer" title="Fechar trailer" className="hit glass grid size-8 place-items-center rounded-full text-label"><X className="size-4" /></button></div>}
      </div>
    </div>
  );
}
