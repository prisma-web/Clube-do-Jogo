import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useNavigation, useRoute } from 'expo-router';
import { leftTabSection } from './section-tab-core';

export function useSectionTab<T>(first: T): [T, Dispatch<SetStateAction<T>>] {
  const navigation = useNavigation();
  const { key } = useRoute();
  const [tab, setTab] = useState(first);
  useEffect(() => navigation.addListener('state', event => {
    if (leftTabSection(event.data.state, key)) setTab(first);
  }), [first, key, navigation]);
  return [tab, setTab];
}
