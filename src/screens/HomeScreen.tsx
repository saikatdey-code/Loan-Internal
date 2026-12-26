/** Admin landing screen. Applicant data is scoped to each application. */
import { Colors } from '../constants/colors';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { AppDrawer, WatermarkBackground, useToast } from '../components';
import { clearApplicationData } from '../services/storage';
import type { MainTabScreenProps } from '../types/navigation';

const HomeScreen: React.FC<MainTabScreenProps<'Home'>> = ({ navigation }) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const toast = useToast();

  const handleStartApply = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    try {
      await clearApplicationData();
      navigation.navigate('AadhaarAuth');
    } catch {
      toast.error('Unable to start an application. Please try again.');
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" />
      <WatermarkBackground opacity={0.06} />
      <View style={styles.topBar}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Open menu"
          onPress={() => setDrawerOpen(true)}
          style={styles.menuButton}
        >
          <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
            <Path
              d="M3 6H21M3 12H21M3 18H21"
              stroke={Colors.primary}
              strokeWidth={2}
              strokeLinecap="round"
            />
          </Svg>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Welcome</Text>
        <Text style={styles.subtitle}>
          Help applicants complete and submit their applications.
        </Text>
        <View style={styles.card}>
          <View style={styles.icon}>
            <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
              <Path
                d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6ZM14 2v6h6M8 14h8M12 10v8"
                stroke={Colors.primary}
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
          <Text style={styles.cardTitle}>Start a new application</Text>
          <Text style={styles.description}>
            Begin by verifying the applicant’s Aadhaar, then complete the
            application details.
          </Text>
          <TouchableOpacity
            testID="start-apply"
            accessibilityRole="button"
            accessibilityState={{ disabled: starting, busy: starting }}
            style={[styles.button, starting && styles.disabled]}
            onPress={handleStartApply}
            disabled={starting}
            activeOpacity={0.85}
          >
            {starting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Start Apply</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
      <AppDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        navigation={navigation}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  topBar: {
    height: 60,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  menuButton: { padding: 8 },
  content: { flexGrow: 1, padding: 24, paddingTop: 40, alignItems: 'center' },
  title: {
    fontSize: 25,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 23,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 30,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderColor: Colors.primaryBorder,
    borderWidth: 1,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
  },
  icon: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: Colors.primaryLight,
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 24,
  },
  button: {
    width: '100%',
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.6 },
  buttonText: { fontSize: 17, fontWeight: '600', color: '#FFFFFF' },
});

export default HomeScreen;
