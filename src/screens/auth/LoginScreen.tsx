/** Email or user ID and password login for application administrators. */
import { Colors } from '../../constants/colors';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo, useToast } from '../../components';
import { adminLogin } from '../../api';
import { saveAdminSession } from '../../services/storage';

interface LoginScreenProps {
  onSuccess?: () => void;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ onSuccess }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [restingViewportHeight, setRestingViewportHeight] = useState(0);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);
  const keyboardExpectedRef = useRef(false);
  const submittingRef = useRef(false);
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const identifierRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const focusedInputRef = useRef<React.ElementRef<typeof TextInput> | null>(
    null,
  );
  const scrollOffsetRef = useRef(0);
  const scrollFrameRef = useRef<number | null>(null);
  const userScrollingRef = useRef(false);
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const toast = useToast();

  const revealFocusedInput = useCallback(() => {
    if (scrollFrameRef.current !== null)
      cancelAnimationFrame(scrollFrameRef.current);
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      const scroll = scrollViewRef.current;
      const input = focusedInputRef.current;
      if (!scroll || !input || userScrollingRef.current) return;
      scroll.measureInWindow((_x, viewportTop, _width, viewportHeight) => {
        input.measureInWindow((_inputX, inputTop, _inputWidth, inputHeight) => {
          if (
            scrollViewRef.current !== scroll ||
            focusedInputRef.current !== input ||
            userScrollingRef.current
          )
            return;
          if (viewportHeight <= 0 || inputHeight <= 0) return;
          const keyboard = Keyboard.metrics();
          if (!keyboard || keyboard.height <= 0) return;
          const viewportBottom = Math.min(
            viewportTop + viewportHeight,
            keyboard.screenY,
          );
          const inputBottom = inputTop + inputHeight;
          // Leave fully visible inputs in place, including those close to the keyboard.
          if (inputBottom > viewportBottom) {
            const adjustment = inputBottom + 24 - viewportBottom;
            scroll.scrollTo({
              y: Math.max(0, scrollOffsetRef.current + adjustment),
              animated: true,
            });
          }
        });
      });
    });
  }, []);

  const updateKeyboardSpace = useCallback(() => {
    const scroll = scrollViewRef.current;
    const keyboard = Keyboard.metrics();
    if (!scroll || !keyboard || keyboard.height <= 0) {
      setKeyboardOverlap(0);
      return;
    }
    scroll.measureInWindow((_x, top, _width, height) => {
      const currentKeyboard = Keyboard.metrics();
      if (
        scrollViewRef.current !== scroll ||
        !currentKeyboard ||
        currentKeyboard.height <= 0
      )
        return;
      // Add only the part overlaying this viewport; resized layouts already have scroll space.
      setKeyboardOverlap(Math.max(0, top + height - currentKeyboard.screenY));
    });
  }, []);

  useEffect(() => {
    if (keyboardOverlap > 0) revealFocusedInput();
  }, [keyboardOverlap, revealFocusedInput]);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      keyboardExpectedRef.current = true;
      updateKeyboardSpace();
      revealFocusedInput();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardExpectedRef.current = false;
      setKeyboardOverlap(0);
      if (scrollFrameRef.current !== null) {
        cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
    });
    return () => {
      shown.remove();
      hidden.remove();
      if (scrollFrameRef.current !== null)
        cancelAnimationFrame(scrollFrameRef.current);
    };
  }, [revealFocusedInput, updateKeyboardSpace]);

  const handleViewportLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = event.nativeEvent.layout.height;
      // Preserve the keyboard-closed page height so centering cannot shift the form.
      if (height > 0 && !keyboardExpectedRef.current && !Keyboard.isVisible()) {
        setRestingViewportHeight(height);
      }
      updateKeyboardSpace();
      revealFocusedInput();
    },
    [revealFocusedInput, updateKeyboardSpace],
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );

  const handleLogin = async () => {
    if (submittingRef.current) return;
    Keyboard.dismiss();
    if (!identifier.trim() || !password.trim()) {
      setError('Please enter your email or user ID and password.');
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const response = await adminLogin({
        email: identifier.trim(),
        password,
        userType: 'admin',
      });
      const failedStatus =
        typeof response.status === 'number'
          ? response.status < 200 || response.status >= 300
          : response.status === false;
      if (response.success === false || failedStatus) {
        throw new Error(
          response.message ||
            'Unable to sign in. Please check your credentials.',
        );
      }
      const token = response.data?.token;
      const profile = response.data?.userDetails;
      if (!token || !profile) {
        throw new Error('The server returned an incomplete login response.');
      }
      await saveAdminSession(token, profile);
      toast.success('Signed in successfully');
      onSuccess?.();
    } catch (err: any) {
      const message =
        err.response?.data?.message ||
        err.message ||
        'Unable to sign in. Please try again.';
      setError(message);
      toast.error(message);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={styles.safeArea}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.scrollView}
          onLayout={handleViewportLayout}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={() => {
            userScrollingRef.current = true;
          }}
          onScrollEndDrag={() => {
            userScrollingRef.current = false;
          }}
          onMomentumScrollBegin={() => {
            userScrollingRef.current = true;
          }}
          onMomentumScrollEnd={() => {
            userScrollingRef.current = false;
          }}
          keyboardDismissMode="none"
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.content, { minHeight: restingViewportHeight }]}>
            <View style={styles.form}>
              <View style={styles.brand}>
                <Logo />
              </View>
              <Text style={styles.title}>Admin Login</Text>
              <Text style={styles.subtitle}>
                Log in with your credentials.
              </Text>
              <Text style={styles.label}>Email or User ID</Text>
              <TextInput
                ref={identifierRef}
                onFocus={() => {
                  focusedInputRef.current = identifierRef.current;
                  keyboardExpectedRef.current = true;
                  revealFocusedInput();
                }}
                onBlur={() => {
                  if (focusedInputRef.current === identifierRef.current) {
                    focusedInputRef.current = null;
                  }
                }}
                testID="admin-identifier"
                accessibilityLabel="Email or User ID"
                style={styles.input}
                value={identifier}
                onChangeText={value => {
                  setIdentifier(value);
                  setError('');
                }}
                placeholder="Enter email or user ID"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="username"
                autoComplete="username"
                editable={!loading}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  ref={passwordRef}
                  onFocus={() => {
                    focusedInputRef.current = passwordRef.current;
                    keyboardExpectedRef.current = true;
                    revealFocusedInput();
                  }}
                  onBlur={() => {
                    if (focusedInputRef.current === passwordRef.current) {
                      focusedInputRef.current = null;
                    }
                  }}
                  testID="admin-password"
                  accessibilityLabel="Password"
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={value => {
                    setPassword(value);
                    setError('');
                  }}
                  placeholder="Enter password"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry={!passwordVisible}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  autoComplete="current-password"
                  editable={!loading}
                  returnKeyType="go"
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    passwordVisible ? 'Hide password' : 'Show password'
                  }
                  onPress={() => setPasswordVisible(value => !value)}
                  style={styles.visibilityButton}
                >
                  <Text style={styles.visibilityText}>
                    {passwordVisible ? 'Hide' : 'Show'}
                  </Text>
                </TouchableOpacity>
              </View>
              {!!error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: loading, busy: loading }}
                style={[styles.button, loading && styles.disabled]}
                onPress={handleLogin}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.buttonText}>Sign In</Text>
                )}
              </TouchableOpacity>
              <Text style={styles.footer}>For sub admins and super admins</Text>
            </View>
          </View>
          <View
            testID="login-keyboard-spacer"
            style={{ height: keyboardOverlap }}
            pointerEvents="none"
            accessible={false}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  scrollView: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  form: { width: '100%', maxWidth: 480 },
  brand: { alignItems: 'center', marginBottom: 32 },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 32,
  },
  label: { fontSize: 14, fontWeight: '600', color: '#334155', marginBottom: 8 },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 16,
    color: '#0F172A',
    fontSize: 16,
    marginBottom: 20,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
  },
  passwordInput: {
    flex: 1,
    height: 52,
    paddingHorizontal: 16,
    color: '#0F172A',
    fontSize: 16,
  },
  visibilityButton: { padding: 14 },
  visibilityText: { color: Colors.primary, fontWeight: '600' },
  error: { color: '#B91C1C', fontSize: 13, lineHeight: 20, marginTop: 12 },
  button: {
    height: 52,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 17 },
  footer: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 20,
  },
});

export default LoginScreen;
