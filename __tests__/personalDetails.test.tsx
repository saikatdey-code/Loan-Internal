import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import PersonalInfoScreen from '../src/screens/PersonalInfoScreen';
import SelectionModal from '../src/components/SelectionModal';
import PhotoUploadModal, {
  type SelectedPhoto,
} from '../src/components/PhotoUploadModal';
import type { LoanDetailsResponse } from '../src/api/loan';
import { getLoanDetailsUnauth, updatePersonalDetails } from '../src/api';
import { clearAll, getToken, saveAdminSession } from '../src/services/storage';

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
  getLoanDetailsUnauth: jest.fn(),
  updatePersonalDetails: jest.fn(),
}));
jest.mock('../src/utils', () => ({
  checkInternetConnection: jest.fn(async () => true),
  showNoInternetAlert: jest.fn(),
}));
jest.mock('../src/components', () => ({
  Logo: () => null,
  VerifyMobileModal: () => null,
  WatermarkBackground: () => null,
  useToast: () => ({ success: jest.fn(), error: jest.fn() }),
}));
jest.mock('../src/components/CalendarModal', () => () => null);
jest.mock('../src/components/SelectionModal', () => () => null);
jest.mock('../src/components/PhotoUploadModal', () => () => null);

let renderer: TestRenderer.ReactTestRenderer;
const navigation = {
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  goBack: jest.fn(),
};
const loanId = 'current-application';
beforeEach(async () => {
  jest.clearAllMocks();
  await clearAll();
  await saveAdminSession('admin-token', { id: 1, userType: 'subAdmin' });
  jest.mocked(getLoanDetailsUnauth).mockResolvedValue({
    success: true,
    data: {
      id: loanId,
      userDetails: {
        name: 'Applicant',
        dob: '1998-08-23',
        phone: '9876543210',
        email: 'applicant@example.com',
        aadhaarVerified: true,
      },
    },
  } as any);
  jest.mocked(updatePersonalDetails).mockResolvedValue({
    success: true,
    data: { id: loanId },
    token: 'applicant-token',
  } as any);
  await act(async () => {
    renderer = TestRenderer.create(
      <PersonalInfoScreen
        navigation={navigation as any}
        route={{ params: { loanId } } as any}
      />,
    );
  });
  await act(async () => {
    renderer.root
      .findByType(SelectionModal)
      .props.onSelect({ label: 'General' });
  });
});
afterEach(async () => {
  await act(async () => {
    renderer.unmount();
  });
});

const save = async () => {
  const button = renderer.root
    .findAllByType(TouchableOpacity)
    .find(item =>
      item
        .findAllByType(Text)
        .some(text => text.props.children === 'Save & Continue'),
    )!;
  await act(async () => {
    await button.props.onPress();
  });
};

const applicantPhoto: SelectedPhoto = {
  uri: 'file:///applicant.jpg',
  fileName: 'applicant.jpg',
  fileSize: 40 * 1024,
  type: 'image/jpeg',
};
const selectPhoto = async (photo = applicantPhoto) => {
  await act(async () => {
    renderer.root.findByType(PhotoUploadModal).props.onPhotoSelected(photo);
  });
};

test('personal details loads applicant email and submits the new contract while retaining the admin session', async () => {
  expect(
    renderer.root.findByProps({ testID: 'applicant-email' }).props.editable,
  ).toBe(true);
  expect(
    renderer.root.findByProps({ testID: 'applicant-email' }).props.value,
  ).toBe('applicant@example.com');
  await act(async () => {
    renderer.root
      .findByProps({ testID: 'applicant-email' })
      .props.onChangeText(' updated@example.com ');
  });
  await selectPhoto();
  await save();
  expect(updatePersonalDetails).toHaveBeenCalledWith({
    loanId,
    name: 'Applicant',
    dob: '1998-08-23',
    category: 'General',
    phone: '9876543210',
    email: 'updated@example.com',
    photo: applicantPhoto,
  });
  expect(navigation.navigate).toHaveBeenCalledWith(
    'SHGDetails',
    expect.objectContaining({ loanId }),
  );
  expect(await getToken()).toBe('admin-token');
});

test('an invalid email stays on personal details without submitting', async () => {
  await act(async () => {
    renderer.root
      .findByProps({ testID: 'applicant-email' })
      .props.onChangeText('invalid-email');
  });
  await save();
  expect(updatePersonalDetails).not.toHaveBeenCalled();
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(
    renderer.root
      .findAllByType(Text)
      .some(text => text.props.children === 'Enter a valid email address'),
  ).toBe(true);
});

test.each([
  {
    isEdit: false,
    loanStatus: 'inprogress',
    fieldList: ['category', 'photo'],
    editable: true,
  },
  {
    isEdit: true,
    loanStatus: 'rejected',
    fieldList: ['email'],
    editable: true,
  },
  {
    isEdit: true,
    loanStatus: 'rejected',
    fieldList: ['photo'],
    editable: false,
  },
])(
  'email editing follows application entry or correction mode: %j',
  async ({ isEdit, loanStatus, fieldList, editable }) => {
    await act(async () => {
      renderer.unmount();
      renderer = TestRenderer.create(
        <PersonalInfoScreen
          navigation={navigation as any}
          route={{ params: { loanId, isEdit, loanStatus, fieldList } } as any}
        />,
      );
    });
    const emailInput = renderer.root.findByProps({ testID: 'applicant-email' });
    expect(emailInput.props.editable).toBe(editable);
    if (editable) {
      await act(async () => {
        emailInput.props.onChangeText('entered@example.com');
      });
      expect(
        renderer.root.findByProps({ testID: 'applicant-email' }).props.value,
      ).toBe('entered@example.com');
    }
  },
);

test('tapping the email box focuses the input', async () => {
  const input = renderer.root.findByProps({ testID: 'applicant-email' });
  const focus = jest.spyOn(input.instance, 'focus');
  try {
    await act(async () => {
      renderer.root
        .findByProps({ testID: 'applicant-email-container' })
        .props.onPress();
    });
    expect(focus).toHaveBeenCalledTimes(1);
  } finally {
    focus.mockRestore();
  }
});

test('a delayed loan-details response does not overwrite an email already entered by the operator', async () => {
  let resolveDetails!: (value: LoanDetailsResponse) => void;
  jest.mocked(getLoanDetailsUnauth).mockReturnValueOnce(
    new Promise(resolve => {
      resolveDetails = resolve;
    }),
  );
  await act(async () => {
    renderer.unmount();
    renderer = TestRenderer.create(
      <PersonalInfoScreen
        navigation={navigation as any}
        route={{ params: { loanId } } as any}
      />,
    );
  });
  await act(async () => {
    renderer.root
      .findByProps({ testID: 'applicant-email' })
      .props.onChangeText('typed@example.com');
  });
  await act(async () => {
    resolveDetails({
      success: true,
      data: { id: loanId, userDetails: { email: 'from-server@example.com' } },
    } as LoanDetailsResponse);
  });
  expect(
    renderer.root.findByProps({ testID: 'applicant-email' }).props.value,
  ).toBe('typed@example.com');
});

test('a missing applicant photo blocks saving and the error clears after a photo is selected', async () => {
  await save();
  expect(updatePersonalDetails).not.toHaveBeenCalled();
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(
    renderer.root
      .findAllByType(Text)
      .some(text => text.props.children === 'Applicant photo is required'),
  ).toBe(true);
  await selectPhoto();
  expect(
    renderer.root
      .findAllByType(Text)
      .some(text => text.props.children === 'Applicant photo is required'),
  ).toBe(false);
  await save();
  expect(updatePersonalDetails).toHaveBeenCalledWith(
    expect.objectContaining({ photo: applicantPhoto }),
  );
  expect(navigation.navigate).toHaveBeenCalledWith(
    'SHGDetails',
    expect.objectContaining({ loanId }),
  );
});

test('a photo object without a file URI cannot satisfy the required photo', async () => {
  await selectPhoto({ ...applicantPhoto, uri: '' });
  await save();
  expect(updatePersonalDetails).not.toHaveBeenCalled();
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test('the applicant photo must still respect the existing 50 KB limit', async () => {
  await selectPhoto({ ...applicantPhoto, fileSize: 51 * 1024 });
  await save();
  expect(updatePersonalDetails).not.toHaveBeenCalled();
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test.each([true, false])(
  'an existing saved photo satisfies corrections only (isEdit=%s)',
  async isEdit => {
    jest.mocked(getLoanDetailsUnauth).mockResolvedValue({
      success: true,
      data: {
        id: loanId,
        userDetails: {
          name: 'Applicant',
          dob: '1998-08-23',
          phone: '9876543210',
          photo: 'https://example.com/existing-photo.jpg',
          aadhaarVerified: true,
        },
      },
    } as LoanDetailsResponse);
    await act(async () => {
      renderer.unmount();
      renderer = TestRenderer.create(
        <PersonalInfoScreen
          navigation={navigation as any}
          route={{ params: { loanId, isEdit } } as any}
        />,
      );
    });
    await act(async () => {
      renderer.root
        .findByType(SelectionModal)
        .props.onSelect({ label: 'General' });
    });
    await save();
    if (isEdit) {
      expect(updatePersonalDetails).toHaveBeenCalledWith(
        expect.objectContaining({ photo: null }),
      );
      expect(navigation.navigate).toHaveBeenCalledWith(
        'SHGDetails',
        expect.objectContaining({ loanId }),
      );
    } else {
      expect(updatePersonalDetails).not.toHaveBeenCalled();
      expect(navigation.navigate).not.toHaveBeenCalled();
    }
  },
);
