/**
 * WEmanipur Design System — Color Palette
 */
export const Colors = {
  // Brand
  primary: '#4F46E5',
  primaryDark: '#3730A3',
  primaryLight: '#EEF2FF',
  primaryTint: '#F5F3FF',
  primarySoft: '#E0E7FF',
  primaryBorder: '#C7D2FE',
  primaryMuted: '#A5B4FC',
  primaryMedium: '#818CF8',
  primaryOverlay: 'rgba(79, 70, 229, 0.9)',
  secondary: '#0284C7',
  secondaryLight: '#F0F9FF',
  accent: '#BE185D',
  accentLight: '#FDF2F8',

  // Backgrounds
  background: '#F8F9FF',
  surface: '#FFFFFF',
  card: '#FFFFFF',

  // Text
  textPrimary: '#0F172A',
  textDark: '#1E1B4B',
  textSecondary: '#64748B',
  textLight: '#64748B',
  textOnPrimary: '#FFFFFF',

  // UI
  border: '#E2E8F0',
  divider: '#F1F5F9',
  inactive: '#E0E7FF',
  overlay: 'rgba(0, 0, 0, 0.5)',

  // Status
  success: '#28A745',
  warning: '#FFC107',
  error: '#DC3545',
  info: '#0284C7',

  // Specific
  dotActive: '#4F46E5',
  dotInactive: '#C7D2FE',
  tabActive: '#4F46E5',
  tabInactive: '#64748B',
} as const;

export type ColorKey = keyof typeof Colors;
