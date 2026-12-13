import { Pressable, StyleSheet, Text, View } from 'react-native';

export function RootCrash({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return (
    <View accessibilityRole="alert" style={styles.page}>
      <Text style={styles.title}>Algo deu errado</Text>
      <Text style={styles.message}>{__DEV__ ? error.message : 'O app encontrou um erro. Tente de novo; se continuar, feche e abra o app.'}</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} style={styles.button}>
        <Text style={styles.label}>Tentar de novo</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: '#111114' },
  title: { color: '#f4f4f5', fontSize: 20, fontWeight: '600', textAlign: 'center' },
  message: { color: '#a1a1aa', fontSize: 15, textAlign: 'center' },
  button: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, backgroundColor: '#27272a' },
  label: { color: '#f4f4f5', fontSize: 15, fontWeight: '600' },
});
