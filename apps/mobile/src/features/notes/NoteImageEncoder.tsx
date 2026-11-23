import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  NOTE_IMAGE_ENCODER_HTML,
  noteImageEncodeCall,
  parseNoteImageEncoderMessage,
} from './note-image';

const ENCODE_TIMEOUT_MS = 20_000;

type Job = { id: string; source: string; resolve: (value: string | null) => void; timer: ReturnType<typeof setTimeout> };

/**
 * Re-encodes note images on a canvas inside an invisible WebView (see note-image.ts). The WebView
 * is mounted only while a job runs, so it costs nothing the rest of the time. `encode` resolves
 * to the smallest data URL the page produced, or null when it could not decode or timed out.
 */
export function useNoteImageEncoder(): { encoder: ReactElement | null; encode(source: string): Promise<string | null> } {
  // The WebView exists while at least one job is pending.
  const [jobCount, setJobCount] = useState(0);
  const webViewRef = useRef<WebView | null>(null);
  const readyRef = useRef(false);
  const jobsRef = useRef(new Map<string, Job>());
  const sequenceRef = useRef(0);

  const finish = useCallback((id: string, value: string | null) => {
    const job = jobsRef.current.get(id);
    if (!job) return;
    clearTimeout(job.timer);
    jobsRef.current.delete(id);
    job.resolve(value);
    setJobCount(count => Math.max(0, count - 1));
  }, []);

  const encode = useCallback((source: string) => new Promise<string | null>(resolve => {
    sequenceRef.current += 1;
    const id = `note-image-${sequenceRef.current}`;
    const timer = setTimeout(() => finish(id, null), ENCODE_TIMEOUT_MS);
    jobsRef.current.set(id, { id, source, resolve, timer });
    setJobCount(count => count + 1);
    // Otherwise the page runs it once it reports ready.
    if (readyRef.current) webViewRef.current?.injectJavaScript(noteImageEncodeCall(id, source));
  }), [finish]);

  const attachWebView = useCallback((instance: WebView | null) => {
    webViewRef.current = instance;
    if (!instance) readyRef.current = false;
  }, []);

  useEffect(() => () => {
    for (const job of jobsRef.current.values()) {
      clearTimeout(job.timer);
      job.resolve(null);
    }
    jobsRef.current.clear();
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    const message = parseNoteImageEncoderMessage(event.nativeEvent.data);
    if (!message) return;
    if (message.type === 'ready') {
      readyRef.current = true;
      for (const job of jobsRef.current.values()) webViewRef.current?.injectJavaScript(noteImageEncodeCall(job.id, job.source));
      return;
    }
    finish(message.id, message.dataUrl);
  }, [finish]);

  const failAll = useCallback(() => {
    for (const id of Array.from(jobsRef.current.keys())) finish(id, null);
  }, [finish]);

  const encoder = jobCount > 0 ? (
    <View pointerEvents="none" style={styles.host} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView
        ref={attachWebView}
        source={{ html: NOTE_IMAGE_ENCODER_HTML }}
        originWhitelist={['*']}
        onMessage={onMessage}
        onError={failAll}
        onContentProcessDidTerminate={failAll}
        onRenderProcessGone={failAll}
        javaScriptEnabled
        style={styles.webview}
      />
    </View>
  ) : null;

  return { encoder, encode };
}

const styles = StyleSheet.create({
  host: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden', left: 0, top: 0 },
  webview: { width: 1, height: 1, backgroundColor: 'transparent' },
});
