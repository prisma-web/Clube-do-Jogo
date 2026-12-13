import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { getMobileSiteUrl } from '@/platform';

const LOAD_LIMIT_MS = 15000;
const SITE = 'https://clubedojogo.prismasoft.net';

function page(videoId: string, origin: string) {
  const query = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin }).toString();
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${query}`;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style></head><body>
<iframe id="p" src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
<script>
var frame=document.getElementById('p');
function send(kind){window.ReactNativeWebView.postMessage(kind)}
function command(func,args){frame.contentWindow.postMessage(JSON.stringify({event:'command',func:func,args:args||[],id:'p'}),'*')}
frame.addEventListener('load',function(){frame.contentWindow.postMessage(JSON.stringify({event:'listening',id:'p',channel:'widget'}),'*');command('addEventListener',['onStateChange']);command('addEventListener',['onError'])});
window.addEventListener('message',function(e){if(e.source!==frame.contentWindow)return;var d=e.data;try{d=typeof d==='string'?JSON.parse(d):d}catch(_){return}if(!d)return;if(d.event==='onError')send('error');else if(d.event==='onStateChange'&&d.info===1)send('playing');else if(d.event==='onStateChange'&&(d.info===0||d.info===2))send('paused');else send('ready')});
</script></body></html>`;
}

export interface TrailerHandle {
  pause: () => void;
}

export function TrailerPlayer({ ref, videoId, onPlaying, onUnavailable }: { ref?: Ref<TrailerHandle>; videoId: string; onPlaying: (playing: boolean) => void; onUnavailable: () => void }) {
  const web = useRef<WebView<object>>(null);
  useImperativeHandle(ref, () => ({ pause: () => web.current?.injectJavaScript("command('pauseVideo');true") }), []);
  const origin = getMobileSiteUrl() ?? SITE;
  const [ready, setReady] = useState(false);
  const fail = useRef(onUnavailable);
  useEffect(() => {
    fail.current = onUnavailable;
  });
  useEffect(() => {
    if (ready) return undefined;
    const timer = setTimeout(() => fail.current(), LOAD_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  return (
    <View className="flex-1 bg-black">
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html: page(videoId, origin), baseUrl: origin }}
        style={{ flex: 1, backgroundColor: '#000000', opacity: ready ? 1 : 0 }}
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(request) => {
          if (request.isTopFrame === false || request.url === 'about:blank' || request.url.startsWith(origin) || request.url.startsWith('https://www.youtube-nocookie.com/embed/')) return true;
          void Linking.openURL(request.url).catch(() => undefined);
          return false;
        }}
        onMessage={(event) => {
          const kind = event.nativeEvent.data;
          if (kind === 'error') return fail.current();
          if (kind !== 'ready') onPlaying(kind === 'playing');
          setReady(true);
        }}
      />
      {ready ? null : (
        <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
          <ActivityIndicator color="#ffffff" />
        </View>
      )}
    </View>
  );
}
