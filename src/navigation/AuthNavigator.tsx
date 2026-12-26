/** Admin authentication. Successful login replaces the auth stack with Home. */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import LoginScreen from '../screens/auth/LoginScreen';
import type {
  AuthStackParamList,
  AuthStackScreenProps,
} from '../types/navigation';

const Stack = createNativeStackNavigator<AuthStackParamList>();

const LoginWrapper: React.FC<AuthStackScreenProps<'Login'>> = ({
  navigation,
}) => (
  <LoginScreen
    onSuccess={() => {
      navigation
        .getParent()
        ?.reset({
          index: 0,
          routes: [{ name: 'MainTabs', params: { screen: 'Home' } }],
        });
    }}
  />
);

const AuthNavigator: React.FC = () => (
  <Stack.Navigator
    initialRouteName="Login"
    screenOptions={{ headerShown: false }}
  >
    <Stack.Screen name="Login" component={LoginWrapper} />
  </Stack.Navigator>
);

export default AuthNavigator;
