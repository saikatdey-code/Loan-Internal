/**
 * WEmanipur — Women Empowerment Manipur
 * Main Application Entry Point
 */
import React, { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { RootNavigator } from './src/navigation';
import { ToastProvider } from './src/components';

import { Colors } from './src/constants/colors';
import AccountWatermark from './src/components/AccountWatermark';
import {
  getToken,
  removeToken,
  restoreLoginMobile,
} from './src/services/storage';


const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.primary,
    background: Colors.background,
    card: Colors.surface,
    text: Colors.textPrimary,
    border: Colors.border,
    notification: Colors.accent,
  },
};

const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const restoreSession = async () => {
      const token = await getToken();
      if (token) {
        await restoreLoginMobile();
      } else {
        await removeToken();
      }
    };
    restoreSession()
      .catch(console.warn)
      .finally(() => setReady(true));
  }, []);
  if (!ready) {
    return null;
  }
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <View style={styles.root}>
          <ToastProvider>
            <NavigationContainer theme={navigationTheme}>
              <StatusBar barStyle="dark-content" />
              <RootNavigator />
            </NavigationContainer>
          </ToastProvider>
          <AccountWatermark />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
});

export default App;
