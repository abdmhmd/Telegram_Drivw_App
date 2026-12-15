import './global.css';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import useStore from './src/store/useStore';

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: '#00FF66',
    background: '#09090b',
    card: '#111113',
    text: '#fafafa',
    border: '#27272a',
    notification: '#00FF66',
  },
};

export default function App() {
  const hydrateAuth = useStore((state) => state.hydrateAuth);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    Promise.resolve(hydrateAuth()).finally(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, [hydrateAuth]);

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-zinc-950">
        <ActivityIndicator size="large" color="#00FF66" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navigationTheme}>
        <StatusBar style="light" />
        <AppNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
