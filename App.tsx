/**
 * WEmanipur — Women Empowerment Manipur
 * Main Application Entry Point
 */
import React, { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { RootNavigator } from './src/navigation';
import { ToastProvider } from './src/components';

import AccountWatermark from './src/components/AccountWatermark';
import {
  getToken,
  removeToken,
  restoreLoginMobile,
} from './src/services/storage';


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
            <NavigationContainer>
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
  },
});

export default App;
