import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import IneligibleApplicantModal from '../src/components/IneligibleApplicantModal';

jest.mock('../src/components/AccountModal', () => {
  return ({ children }: { children: React.ReactNode }) => children;
});

let renderer: TestRenderer.ReactTestRenderer;

async function renderModal(message?: string) {
  const onGoBack = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(
      <IneligibleApplicantModal
        visible
        message={message}
        onGoBack={onGoBack}
      />,
    );
  });
  const text = renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .join(' ');
  return { text, onGoBack };
}

afterEach(async () => {
  await act(async () => renderer?.unmount());
});

test.each([
  'error, in verify aadhaar card3',
  'Unable to retrieve female applicant records',
  undefined,
])(
  'shows a generic error without eligibility or verified claims: %s',
  async message => {
    const { text, onGoBack } = await renderModal(message);
    expect(text).toContain('Verification Error');
    expect(text).toContain(
      message ?? 'Unable to verify Aadhaar. Please try again.',
    );
    expect(text).not.toContain('exclusively for women');
    expect(text).not.toContain('Verified via UIDAI DigiLocker');
    expect(text).not.toContain('Eligibility Notice');

    await act(async () => {
      renderer.root.findAllByType(TouchableOpacity).at(-1)!.props.onPress();
    });
    expect(onGoBack).toHaveBeenCalledTimes(1);
  },
);

test.each(['Applicant must be female', 'Applicant must be FEMALE.'])(
  'preserves the women-only eligibility modal for %s',
  async message => {
    const { text } = await renderModal(message);
    expect(text).toContain('Eligibility Notice');
    expect(text).toContain(message);
    expect(text).toContain('exclusively for women');
    expect(text).toContain('Verified via UIDAI DigiLocker');
  },
);
