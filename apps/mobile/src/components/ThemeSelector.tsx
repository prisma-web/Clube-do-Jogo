import { View } from 'react-native';
import { useSelectableThemes } from '@clube-do-jogo/client';
import { setThemePref, useThemePref } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { ListSection } from '@/ui/list';
import { bounded, FEW_MAX } from '@/ui/bounded';

const unlockAll = __DEV__ && process.env.EXPO_PUBLIC_UNLOCK_ALL_THEMES === 'true';

export function ThemeColors({ colors }: { colors: readonly string[] }) {
  return (
    <View className="mb-2 flex-row gap-1.5">
      {bounded(colors, FEW_MAX).map((color) => (
        <View key={color} className="size-5 rounded-full border-hairline border-separator" style={{ backgroundColor: color }} />
      ))}
    </View>
  );
}

export function ThemeSelector() {
  const [theme] = useThemePref();
  const options = useSelectableThemes(unlockAll);
  return (
    <ListSection title="Tema">
      <View accessibilityRole="radiogroup" accessibilityLabel="Tema visual" className="flex-row flex-wrap gap-2 p-3">
        {bounded(options, FEW_MAX).map((option) => {
          const selected = option.id === theme;
          return (
            <Press
              key={option.id}
              label={option.name}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => setThemePref(option.id)}
              className={`w-[48.5%] overflow-hidden rounded-control p-3 ${selected ? 'border-[1.5px] border-accent bg-accent-soft' : 'border-[1.5px] border-transparent bg-fill-4'}`}
            >
              {selected ? (
                <View className="absolute right-2 top-2 size-6 items-center justify-center rounded-full bg-accent-solid">
                  <Icon name="check" size={14} color="accent-fg" />
                </View>
              ) : null}
              <ThemeColors colors={option.colors} />
              <Text numberOfLines={1} className="text-subhead font-semibold text-label">
                {option.name}
              </Text>
            </Press>
          );
        })}
      </View>
    </ListSection>
  );
}
