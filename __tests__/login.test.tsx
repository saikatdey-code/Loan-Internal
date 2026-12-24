import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput, TouchableOpacity } from 'react-native';
import LoginScreen from '../src/screens/auth/LoginScreen';
import { getToken, getUserProfile, clearAll } from '../src/services/storage';
import { getLoginMobileSnapshot } from '../src/state/loginIdentity';
import { applicantLogin, verifyOtp } from '../src/api';

jest.mock('@react-native-async-storage/async-storage', () => {
  const values = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: async (key: string) => {
        values.delete(key);
      },
      clear: async () => {
        values.clear();
      },
    },
  };
});
jest.mock('../src/api', () => ({
  applicantLogin: jest.fn(),
  resendOtp: jest.fn(),
  verifyOtp: jest.fn(),
}));
jest.mock('../src/components', () => ({
  Logo: () => null,
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  }),
}));
jest.mock('../src/components/auth', () => {
  const ReactModule = require('react');
  const { TextInput: Input } = require('react-native');
  return {
    PhoneInputField: (props: object) => ReactModule.createElement(Input, props),
    AuthHeader: () => null,
    LandscapeFooter: () => null,
    SecurityNoticeCard: () => null,
    SecurityFooter: () => null,
    OtpInputBoxes: (props: object) => ReactModule.createElement(Input, { ...props, testID: 'otp-input' }),
    VerifyingSpinner: () => null,
    SuccessBadge: () => null,
    WatermarkBackground: () => null,
  };
});

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await clearAll();
});

afterEach(() => {
  jest.useRealTimers();
});

const pressButton = async (renderer: TestRenderer.ReactTestRenderer, label: string) => {
  const button = renderer.root.findAllByType(TouchableOpacity).find(item =>
    item.findAllByType(Text).some(text => text.props.children === label),
  )!;
  await act(async () => {
    await button.props.onPress();
  });
};

test('login calls the OTP APIs and publishes the watermark only after verification', async () => {
  jest.mocked(applicantLogin).mockResolvedValue({ success: true, message: 'OTP sent' });
  jest.mocked(verifyOtp)
    .mockResolvedValueOnce({ success: false, message: 'Invalid OTP' })
    .mockResolvedValueOnce({
      success: true,
      message: 'Verified',
      data: {
        token: 'backend-session-token',
        userDetails: {
          id: 1, phone: '9123456789', name: 'Applicant', email: null,
          cc: '+91', userType: 'applicant', otp: null,
        },
      },
    });
  const onSuccess = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<LoginScreen onSuccess={onSuccess} />);
  });
  await act(async () => {
    renderer.root.findByType(TextInput).props.onChangeText('9876543210');
  });
  await pressButton(renderer, 'Send OTP');
  expect(applicantLogin).toHaveBeenCalledWith({ phone: '9876543210', isDraft: true });
  expect(onSuccess).not.toHaveBeenCalled();
  expect(await getToken()).toBeNull();
  expect(getLoginMobileSnapshot()).toBeNull();
  await act(async () => {
    renderer.root.findByProps({ testID: 'otp-input' }).props.onChangeOtp('123456');
  });
  await pressButton(renderer, 'Verify OTP');
  expect(verifyOtp).toHaveBeenCalledWith({ data: expect.any(String) });
  expect(await getToken()).toBeNull();
  expect(getLoginMobileSnapshot()).toBeNull();
  await pressButton(renderer, 'Verify OTP');
  expect(await getToken()).toBe('backend-session-token');
  expect(await getUserProfile()).toMatchObject({ phone: '9123456789' });
  expect(getLoginMobileSnapshot()).toBe('9876543210');
  await act(async () => {
    jest.advanceTimersByTime(3000);
  });
  expect(onSuccess).toHaveBeenCalledTimes(1);
  await act(async () => {
    renderer.unmount();
  });
});
