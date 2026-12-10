import { Text, View } from 'react-native';

export default function Spike() {
  return (
    <View className="flex-1 bg-bg p-4">
      <Text className="ui-text text-large-title font-display">Spike</Text>
      <View className="mt-4 h-12 rounded-card bg-bg-2" />
      <View className="mt-4 h-12 rounded-button bg-button-fill" />
      <Text className="ui-text text-label-2">label-2</Text>
    </View>
  );
}
