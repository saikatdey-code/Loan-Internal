import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import LoginScreen from '../src/screens/auth/LoginScreen';
import HomeScreen from '../src/screens/HomeScreen';
import ReviewApplicationScreen from '../src/screens/ReviewApplicationScreen';
import {
  clearAll,
  clearApplicationData,
  getAdminProfile,
  getLoanId,
  getStoredLoanDetails,
  getToken,
  getUserProfile,
  saveAdminSession,
  setApplicantToken,
  setLoanId,
  setStoredLoanDetails,
  setUserProfile,
} from '../src/services/storage';
import { adminLogin } from '../src/api';
import {getLoginMobileSnapshot} from '../src/state/loginIdentity';
import {
  getLoanDetailsAuth,
  getLoanList,
  submitDeclarationDetails,
} from '../src/api/loan';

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
jest.mock('../src/api', () => ({ adminLogin: jest.fn() }));
jest.mock('../src/api/loan', () => ({
  getLoanDetailsAuth: jest.fn(),
  getLoanList: jest.fn(),
  submitDeclarationDetails: jest.fn(),
}));
jest.mock('../src/components/SelectionModal', () => () => null);
jest.mock('../src/components', () => ({
  Logo: () => null,
  WatermarkBackground: () => null,
  AppDrawer: () => null,
  SubmissionSuccessModal: () => null,
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  }),
}));

const admin = { id: 1, name: 'Operator', userType: 'sub_admin' };
const backendAdmin = {
  ...admin,
  userType: 'admin',
  userName: 'operator123',
  email: 'operator@example.com',
  phone: null,
  cc: null,
  alternatePhone: '9876543210',
  forcedPasswordChange: true,
  roles: [
    {
      id: 1,
      roleId: 2,
      assignId: 1,
      expireAt: null,
      status: 'A',
      roleDetails: { id: 2, name: 'Live Application' },
    },
  ],
  applicationStats: {
    added: 1,
    published: 0,
    liveCount: 0,
    verifiedPhone: 1,
    verifiedAadhaar: 0,
    allowedLive: 0,
    remainingLive: 0,
  },
};
let renderer: TestRenderer.ReactTestRenderer;

beforeEach(async () => {
  jest.clearAllMocks();
  await clearAll();
});
afterEach(async () => {
  if (renderer)
    await act(async () => {
      renderer.unmount();
    });
});

const pressButton = async (label: string) => {
  const button = renderer.root
    .findAllByType(TouchableOpacity)
    .find(item =>
      item.findAllByType(Text).some(text => text.props.children === label),
    )!;
  expect(button).toBeDefined();
  await act(async () => {
    await button.props.onPress();
  });
};

const enterCredentials = async (identifier = 'operator@example.com') => {
  await act(async () => {
    renderer.root
      .findByProps({ testID: 'admin-identifier' })
      .props.onChangeText(identifier);
    renderer.root
      .findByProps({ testID: 'admin-password' })
      .props.onChangeText('password');
  });
};

test.each(['operator@example.com', 'operator123'])(
  'admin signs in using %s without an existing application',
  async identifier => {
    jest.mocked(adminLogin).mockResolvedValue({
      success: true,
      status: 200,
      message: 'Logged in successfully',
      data: { token: 'admin-token', userDetails: backendAdmin },
    });
    const onSuccess = jest.fn();
    await act(async () => {
      renderer = TestRenderer.create(<LoginScreen onSuccess={onSuccess} />);
    });
    await enterCredentials(identifier);
    await pressButton('Sign In');
    expect(adminLogin).toHaveBeenCalledWith({
      email: identifier,
      password: 'password',
      userType: 'admin',
    });
    expect(await getToken()).toBe('admin-token');
    expect(await getAdminProfile()).toEqual(backendAdmin);
    expect(getLoginMobileSnapshot()).toBe(backendAdmin.alternatePhone);
    expect(await getLoanId()).toBeNull();
    expect(onSuccess).toHaveBeenCalledTimes(1);
  },
);

test('empty credentials are rejected before making a request', async () => {
  await act(async () => {
    renderer = TestRenderer.create(<LoginScreen />);
  });
  await pressButton('Sign In');
  expect(adminLogin).not.toHaveBeenCalled();
});

test.each([
  { success: false, message: 'Invalid credentials' },
  {
    success: true,
    status: 403,
    data: { token: 'rejected-token', userDetails: backendAdmin },
  },
  { success: true, data: { userDetails: admin } },
  {
    success: true,
    data: {
      token: 'applicant-token',
      userDetails: { ...admin, userType: 'applicant' },
    },
  },
])(
  'failed, incomplete or non-admin login cannot open Home: %j',
  async response => {
    jest.mocked(adminLogin).mockResolvedValue(response);
    const onSuccess = jest.fn();
    await act(async () => {
      renderer = TestRenderer.create(<LoginScreen onSuccess={onSuccess} />);
    });
    await enterCredentials();
    await pressButton('Sign In');
    expect(await getToken()).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
  },
);

test('a network error keeps the admin on login', async () => {
  jest.mocked(adminLogin).mockRejectedValue(new Error('Network unavailable'));
  const onSuccess = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(<LoginScreen onSuccess={onSuccess} />);
  });
  await enterCredentials();
  await pressButton('Sign In');
  expect(await getToken()).toBeNull();
  expect(onSuccess).not.toHaveBeenCalled();
});

test('Start Apply clears previous applicant data and opens Aadhaar without signing out', async () => {
  await saveAdminSession('admin-token', admin);
  await setLoanId('previous-applicant');
  await setStoredLoanDetails({ id: 'previous-applicant' });
  await setUserProfile({ name: 'Previous applicant' });
  const navigation = { navigate: jest.fn() };
  await act(async () => {
    renderer = TestRenderer.create(
      <HomeScreen navigation={navigation as any} route={{} as any} />,
    );
  });
  await pressButton('Start Apply');
  expect(navigation.navigate).toHaveBeenCalledWith('AadhaarAuth');
  expect(await getLoanId()).toBeNull();
  expect(await getStoredLoanDetails()).toBeNull();
  expect(await getUserProfile()).toBeNull();
  expect(await getToken()).toBe('admin-token');
  expect(await getAdminProfile()).toEqual(admin);
  expect(getLoanList).not.toHaveBeenCalled();
});

test('applicant verification cannot replace the admin session and clearing applicant data preserves it', async () => {
  await saveAdminSession('admin-token', { ...admin, userType: 'superAdmin' });
  await setUserProfile({ name: 'Applicant' });
  await setApplicantToken('applicant-token');
  expect(await getToken()).toBe('admin-token');
  expect((await getAdminProfile())?.name).toBe('Operator');
  await clearApplicationData();
  expect(await getUserProfile()).toBeNull();
  expect(await getToken()).toBe('admin-token');
});

test('successful submission returns to Home, removes application history and preserves the admin session', async () => {
  await saveAdminSession('admin-token', admin);
  await setLoanId('current-application');
  jest.mocked(getLoanDetailsAuth).mockResolvedValue({
    success: true,
    data: {
      id: 'current-application',
      fieldList: ['personal'],
      declearedName: 'Applicant',
      declearedGuardianName: 'Guardian',
      userDetails: { name: 'Applicant' },
    },
  } as any);
  jest
    .mocked(submitDeclarationDetails)
    .mockResolvedValue({ success: true } as any);
  const navigation = { reset: jest.fn(), goBack: jest.fn() };
  await act(async () => {
    renderer = TestRenderer.create(
      <ReviewApplicationScreen
        navigation={navigation as any}
        route={{ params: { loanId: 'current-application' } } as any}
      />,
    );
  });
  await pressButton('Submit Application');
  expect(submitDeclarationDetails).toHaveBeenCalledWith(
    expect.objectContaining({ loanId: 'current-application' }),
  );
  // The success dialog routes all dismissal paths through the same completion action.
  const modal = renderer.root.findByType(
    require('../src/components').SubmissionSuccessModal,
  );
  expect(modal.props.visible).toBe(true);
  await act(async () => {
    await modal.props.onGoToDashboard();
  });
  expect(navigation.reset).toHaveBeenCalledWith({
    index: 0,
    routes: [{ name: 'MainTabs', params: { screen: 'Home' } }],
  });
  expect(await getToken()).toBe('admin-token');
  expect(await getLoanId()).toBeNull();
  expect(await getStoredLoanDetails()).toBeNull();
});

test('submission failure keeps the application and admin session available for retry', async () => {
  await saveAdminSession('admin-token', admin);
  await setLoanId('current-application');
  jest.mocked(getLoanDetailsAuth).mockResolvedValue({
    success: true,
    data: {
      id: 'current-application',
      fieldList: ['personal'],
      declearedName: 'Applicant',
      declearedGuardianName: 'Guardian',
    },
  } as any);
  jest
    .mocked(submitDeclarationDetails)
    .mockResolvedValue({ success: false, message: 'Try again' } as any);
  const navigation = { reset: jest.fn(), goBack: jest.fn() };
  await act(async () => {
    renderer = TestRenderer.create(
      <ReviewApplicationScreen
        navigation={navigation as any}
        route={{ params: { loanId: 'current-application' } } as any}
      />,
    );
  });
  await pressButton('Submit Application');
  const modal = renderer.root.findByType(
    require('../src/components').SubmissionSuccessModal,
  );
  expect(modal.props.visible).toBe(false);
  expect(navigation.reset).not.toHaveBeenCalled();
  expect(await getToken()).toBe('admin-token');
  expect(await getLoanId()).toBe('current-application');
});

test('a review without a selected applicant never chooses an application from the admin loan list', async () => {
  const navigation = { reset: jest.fn(), goBack: jest.fn() };
  await act(async () => {
    renderer = TestRenderer.create(
      <ReviewApplicationScreen
        navigation={navigation as any}
        route={{ params: {} } as any}
      />,
    );
  });
  expect(getLoanList).not.toHaveBeenCalled();
  expect(getLoanDetailsAuth).not.toHaveBeenCalled();
  expect(submitDeclarationDetails).not.toHaveBeenCalled();
});
