import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import MobileVerificationScreen from '../src/screens/auth/MobileVerificationScreen';
import { VerifyMobileModal } from '../src/components/VerifyMobileModal';
import { OtpInputBoxes } from '../src/components/auth';
import { sendPhoneOtp, verifyLoanOtp } from '../src/api';
import { getLoanId } from '../src/services/storage';

const mockToast = { error: jest.fn(), success: jest.fn(), warning: jest.fn() };
jest.mock('../src/api', () => ({
  sendPhoneOtp: jest.fn(),
  verifyLoanOtp: jest.fn(),
  resendOtp: jest.fn(),
}));
jest.mock('../src/services/storage', () => ({
  getLoanId: jest.fn(),
  setApplicantToken: jest.fn(),
  setUserProfile: jest.fn(),
}));
jest.mock('../src/components', () => ({
  Logo: () => null,
  useToast: () => mockToast,
}));
jest.mock('../src/components/Logo', () => () => null);
jest.mock('../src/components/Toast', () => ({ useToast: () => mockToast }));
jest.mock(
  '../src/components/AccountModal',
  () =>
    ({ children }: any) =>
      children,
);
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: any) => children,
}));
jest.mock('../src/components/auth', () => ({
  PhoneInputField: () => null,
  OtpInputBoxes: () => null,
  SecurityNoticeCard: () => null,
  SecurityFooter: () => null,
  LandscapeFooter: () => null,
  WatermarkBackground: () => null,
}));

let renderer: TestRenderer.ReactTestRenderer;
const navigation = { navigate: jest.fn(), goBack: jest.fn() };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest
    .mocked(sendPhoneOtp)
    .mockResolvedValue({ status: true, message: 'Sent' });
  jest
    .mocked(verifyLoanOtp)
    .mockResolvedValue({ status: true, message: 'Verified' });
  jest.mocked(getLoanId).mockResolvedValue(null);
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  jest.useRealTimers();
});

async function press(label: string) {
  const button = renderer.root
    .findAllByType(TouchableOpacity)
    .find(node =>
      node.findAllByType(Text).some(text => text.props.children === label),
    );
  expect(button).toBeDefined();
  await act(async () => button!.props.onPress());
}

async function enterOtp(kind: string, loanId?: string, otp = '012345') {
  await act(async () => {
    renderer = TestRenderer.create(
      kind === 'screen' ? (
        <MobileVerificationScreen
          navigation={navigation as any}
          route={{ params: { loanId, phone: '98765 43210' } } as any}
        />
      ) : (
        <VerifyMobileModal
          visible
          loanId={loanId}
          initialPhone="98765 43210"
          onClose={jest.fn()}
          onSuccess={jest.fn()}
        />
      ),
    );
  });
  await press('Send OTP');
  await act(async () =>
    renderer.root.findByType(OtpInputBoxes).props.onChangeOtp(otp),
  );
  await press('Verify & Proceed');
}

describe.each(['screen', 'modal'])('%s loan OTP payload', kind => {
  test('sends the active loan, normalized phone and OTP with a leading zero', async () => {
    jest.mocked(getLoanId).mockResolvedValue('stale-stored-loan');
    await enterOtp(kind, 'active-loan');
    expect(verifyLoanOtp).toHaveBeenCalledWith({
      loanId: 'active-loan',
      phone: '9876543210',
      otp: '012345',
    });
    if (kind === 'screen') {
      expect(navigation.navigate).toHaveBeenCalledWith(
        'PersonalInfo',
        expect.objectContaining({
          loanId: 'active-loan',
          verifiedPhone: '9876543210',
        }),
      );
    }
  });
  test('uses the stored loan when no loan is provided', async () => {
    jest.mocked(getLoanId).mockResolvedValue('stored-loan');
    await enterOtp(kind);
    expect(verifyLoanOtp).toHaveBeenCalledWith({
      loanId: 'stored-loan',
      phone: '9876543210',
      otp: '012345',
    });
  });
  test('does not submit without a loan ID', async () => {
    await enterOtp(kind);
    expect(verifyLoanOtp).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith(
      'Application not found. Please start again from Home.',
    );
  });
  test.each(['12345a', '1234567'])('rejects malformed OTP %s', async otp => {
    await enterOtp(kind, 'active-loan', otp);
    expect(verifyLoanOtp).not.toHaveBeenCalled();
    expect(mockToast.warning).toHaveBeenCalledWith(
      'Please enter the complete 6-digit OTP.',
    );
  });
});
