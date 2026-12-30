import * as SecureStore from 'expo-secure-store';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { LAST_ROOT_TAB_KEY, rootTabHref } from '@/navigation-state';

function readInitialTab() {
  try {
    return rootTabHref(SecureStore.getItem(LAST_ROOT_TAB_KEY));
  } catch {
    return rootTabHref(null);
  }
}

export default function Index() {
  const [destination] = useState(readInitialTab);
  return <Redirect href={destination} />;
}
