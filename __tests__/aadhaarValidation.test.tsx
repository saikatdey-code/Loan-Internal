import React from 'react';
import TestRenderer, {act} from 'react-test-renderer';
import {Text, TextInput, TouchableOpacity} from 'react-native';
import AadhaarAuthScreen from '../src/screens/auth/AadhaarAuthScreen';
import {verifyAadhaar} from '../src/api';
import {isValidAadhaar} from '../src/utils/aadhaar';

jest.mock('../src/api', () => ({verifyAadhaar: jest.fn()}));
jest.mock('../src/services/storage', () => ({}));
jest.mock('../src/components', () => ({
  Logo: () => null,
  DigiLockerModal: () => null,
  IneligibleApplicantModal: () => null,
  useToast: () => ({error: jest.fn(), info: jest.fn()}),
}));
jest.mock('../src/components/auth', () => ({
  AadhaarInput: jest.requireActual('../src/components/auth/AadhaarInput').default,
  AuthHeader: () => null,
  WatermarkBackground: () => null,
}));

// Synthetic checksum fixtures; these do not represent verified identities.
const validNumber = '234123412346';

test('accepts a valid format and checksum', () => {
  expect(isValidAadhaar(validNumber)).toBe(true);
});

test.each(['', '23412341234', '2341234123467', '034123412346', '134123412346', '234123412345', '2341 2341 2346', '23412341234a'])(
  'rejects invalid Aadhaar input: %s',
  value => expect(isValidAadhaar(value)).toBe(false),
);

test('detects every single-digit typo and adjacent unequal digit swap', () => {
  for (let index = 0; index < validNumber.length; index++) {
    for (let digit = 0; digit <= 9; digit++) {
      if (String(digit) === validNumber[index]) continue;
      const typo = validNumber.slice(0, index) + digit + validNumber.slice(index + 1);
      expect(isValidAadhaar(typo)).toBe(false);
    }
    if (index < validNumber.length - 1 && validNumber[index] !== validNumber[index + 1]) {
      const swapped = validNumber.slice(0, index) + validNumber[index + 1] + validNumber[index] + validNumber.slice(index + 2);
      expect(isValidAadhaar(swapped)).toBe(false);
    }
  }
});

test('blocks invalid numbers, shows an inline error, and allows a corrected number', async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  const verify = jest.mocked(verifyAadhaar);
  verify.mockResolvedValue({status: true, data: 'https://example.com/login', message: 'Continue'});
  try {
    await act(async () => {
      renderer = TestRenderer.create(
        <AadhaarAuthScreen navigation={{goBack: jest.fn()} as any} route={{params: {applicationId: 'test-application'}} as any} />,
      );
    });
    const enterNumber = async (number: string) => {
      await act(async () => renderer.root.findByType(TextInput).props.onChangeText(number));
    };
    const pressVerify = async () => {
      await act(async () => {
        await renderer.root.findByType(TouchableOpacity).props.onPress();
      });
    };
    await enterNumber('234123412345');
    await pressVerify();
    expect(verify).not.toHaveBeenCalled();
    const errorMessage = 'Invalid Aadhaar number. Please check the 12 digits on your Aadhaar card and try again.';
    expect(renderer.root.findAllByType(Text).some(node => node.props.children === errorMessage)).toBe(true);

    await enterNumber(validNumber);
    expect(renderer.root.findAllByType(Text).some(node => node.props.children === errorMessage)).toBe(false);
    await pressVerify();
    expect(verify).toHaveBeenCalledWith({aadhaarNo: validNumber, consent: true, source: 'app', applicationId: 'test-application'});
  } finally {
    await act(async () => renderer?.unmount());
  }
});
