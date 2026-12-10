import { useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { getMobileSiteUrl } from '@/platform';
import { useDark } from '@/theme';
import { Text } from '@/ui/base';

const siteKey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';

export const captchaRequired = Boolean(siteKey);

function page(theme: 'light' | 'dark') {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:transparent;display:flex;justify-content:center}</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ready&render=explicit" async defer></script></head><body><div id="w"></div><script>
function send(kind, token){window.ReactNativeWebView.postMessage(JSON.stringify({kind:kind,token:token||''}))}
function ready(){turnstile.render('#w',{sitekey:${JSON.stringify(siteKey)},theme:'${theme}',callback:function(t){send('token',t)},'expired-callback':function(){send('token','')},'error-callback':function(){send('error','')}})}
</script></body></html>`;
}

export function Captcha({ onToken, resetKey = 0 }: { onToken: (token: string) => void; resetKey?: number }) {
  const dark = useDark();
  const [failed, setFailed] = useState(false);
  const site = getMobileSiteUrl();
  if (!siteKey) return null;
  if (!site) return <Text className="text-center text-footnote text-sys-red">A verificação de segurança não está configurada.</Text>;
  return (
    <View className="items-center">
      <WebView
        key={resetKey}
        originWhitelist={['*']}
        source={{ html: page(dark ? 'dark' : 'light'), baseUrl: site }}
        style={{ width: 300, height: 70, backgroundColor: 'transparent' }}
        scrollEnabled={false}
        setSupportMultipleWindows={false}
        onMessage={(event) => {
          try {
            const message = JSON.parse(event.nativeEvent.data) as { kind: string; token: string };
            if (message.kind === 'error') {
              setFailed(true);
              onToken('');
            } else {
              setFailed(false);
              onToken(message.token);
            }
          } catch {
            onToken('');
          }
        }}
      />
      {failed ? <Text className="mt-1 text-center text-footnote text-sys-red">A verificação não carregou. Volte e abra esta tela de novo.</Text> : null}
    </View>
  );
}
