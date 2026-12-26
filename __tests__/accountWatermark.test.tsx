import {AxiosError} from 'axios';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AccountWatermark from '../src/components/AccountWatermark';
import AccountModal from '../src/components/AccountModal';
import {
  getLoginMobileSnapshot,
  publishLoginMobile,
} from '../src/state/loginIdentity';
import {
  clearAll,
  getToken,
  getUserProfile,
  setToken,
  restoreLoginMobile,
  setLoginMobile,
  setUserProfile,
  saveAdminSession,
  clearApplicationData,
  removeToken,
} from '../src/services/storage';
import apiClient from '../src/api/client';
import {decryptAes256Cbc} from '../src/utils/crypto';
import { checkInternetConnection } from '../src/utils/network';
import { adminLogin, getAadhaarDetails, sendPhoneOtp, verifyOtp, verifyLoanOtp } from '../src/api/auth';
import { API_BASE_URL } from '../src/api/config';

jest.mock('@react-native-async-storage/async-storage', () => {
  const values = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => values.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        values.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        values.delete(key);
      }),
      clear: jest.fn(async () => {
        values.clear();
      }),
    },
  };
});

beforeEach(async () => {
  await clearAll();
});

test('identity survives restart and stays fixed when applicant phone changes', async () => {
  await setToken('session-token');
  await setLoginMobile('+91 98765 43210');
  await setUserProfile({ phone: '9123456789' });
  expect(getLoginMobileSnapshot()).toBe('9876543210');
  publishLoginMobile(null);
  await restoreLoginMobile();
  expect(getLoginMobileSnapshot()).toBe('9876543210');
  await clearAll();
  expect(getLoginMobileSnapshot()).toBeNull();
  expect(await restoreLoginMobile()).toBeNull();
});

test('rejects malformed identity instead of placing it on screenshots', async () => {
  await expect(setLoginMobile('123')).rejects.toThrow('valid 10-digit');
  expect(getLoginMobileSnapshot()).toBeNull();
});

test('does not publish an identity if saving it fails', async () => {
  jest
    .mocked(AsyncStorage.setItem)
    .mockRejectedValueOnce(new Error('disk full'));
  await expect(setLoginMobile('9876543210')).rejects.toThrow('disk full');
  expect(getLoginMobileSnapshot()).toBeNull();
});

test('watermark repeats login identity without consuming touches and disappears on logout', async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<AccountWatermark />);
  });
  expect(renderer.toJSON()).toBeNull();
  await act(async () => {
    await saveAdminSession('admin-token', {id: 1, userType: 'admin', phone: null, alternatePhone: '9876543210'});
  });
  const overlay = renderer.root.findByProps({ testID: 'account-watermark' });
  expect(overlay.props.pointerEvents).toBe('none');
  expect(overlay.props.accessibilityElementsHidden).toBe(true);
  expect(
    JSON.stringify(renderer.toJSON()).match(/9876543210/g)!.length,
  ).toBeGreaterThan(1);
  const watermark = JSON.stringify(renderer.toJSON());
  expect(watermark).not.toContain('Mobile');
  expect(watermark).not.toContain('+91');
  expect(watermark).not.toContain('Application ID');
  expect(watermark).not.toContain('WE-DEMO-2026-001');
  await act(async () => {
    await clearAll();
  });
  expect(renderer.toJSON()).toBeNull();
  await act(async () => {
    renderer.unmount();
  });
});

test('native dialogs include their own account watermark', async () => {
  await saveAdminSession('admin-token', {id: 1, userType: 'admin', phone: null, alternatePhone: '9876543210'});
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<AccountModal visible />);
  });
  expect(
    renderer.root.findByProps({ testID: 'account-watermark' }),
  ).toBeDefined();
  expect(JSON.stringify(renderer.toJSON())).toContain('9876543210');
  await act(async () => {
    renderer.unmount();
  });
});

test.each([
  { method: 'get', authenticated: false, contentType: 'application/json' },
  { method: 'post', authenticated: true, contentType: 'application/json' },
  { method: 'post', authenticated: true, contentType: 'multipart/form-data' },
])('API headers survive $method requests with $contentType (authenticated=$authenticated)', async ({ method, authenticated, contentType }) => {
  if (authenticated) {
    await setToken('backend-session-token');
  }
  const adapter = jest.fn(async config => ({
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  const response = await apiClient.request({
    method,
    url: '/api/loan/list',
    adapter,
    headers: { 'Content-Type': contentType },
  });
  expect(response.data).toEqual({ success: true });
  expect(adapter).toHaveBeenCalledWith(expect.objectContaining({
    baseURL: API_BASE_URL,
    url: '/api/loan/list',
  }));
  const headers = adapter.mock.calls[0][0].headers;
  expect(Object.keys(headers).some(key => key.toLowerCase() === 'appid')).toBe(false);
  expect(headers['Content-Type']).toBe(contentType);
  expect(headers.Authorization).toBe(authenticated ? 'Bearer backend-session-token' : undefined);
});

test('connectivity checks reach the network', async () => {
  const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ status: 204 } as Response);
  try {
    expect(await checkInternetConnection()).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://clients3.google.com/generate_204'),
      expect.objectContaining({ method: 'HEAD' }),
    );
  } finally {
    fetchSpy.mockRestore();
  }
});

test('retired preview sessions clear demo data and the watermark identity', async () => {
  await setToken('wemanipur-static-preview');
  await setLoginMobile('9876543210');
  await setUserProfile({ name: 'Demo user' });
  expect(await getToken()).toBeNull();
  expect(await getUserProfile()).toBeNull();
  expect(getLoginMobileSnapshot()).toBeNull();
  expect(await restoreLoginMobile()).toBeNull();
});

test.each(['sendPhoneOtp', 'verifyOtp', 'aadhaarDetails'])(
  '%s fetch fallback omits the retired appId header',
  async endpoint => {
    const requestSpy = jest.spyOn(apiClient, endpoint === 'aadhaarDetails' ? 'get' : 'post')
      .mockRejectedValue(new Error('Network unavailable'));
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);
    try {
      if (endpoint === 'sendPhoneOtp') {
        await sendPhoneOtp({ phone: '9876543210' });
      } else if (endpoint === 'verifyOtp') {
        await verifyOtp({ data: 'test-payload' });
      } else {
        await getAadhaarDetails(`${API_BASE_URL}/api/aadhaar-details?aadhaarToken=test`);
      }
      expect(fetchSpy).toHaveBeenCalled();
      const headers = fetchSpy.mock.calls[0][1]?.headers || {};
      expect(Object.keys(headers).some(key => key.toLowerCase() === 'appid')).toBe(false);
    } finally {
      requestSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  },
);


test('admin login sends the supplied API contract', async () => {
  const payload = {email: 'operator123', password: 'test-password', userType: 'admin' as const};
  const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({data: {success: true}});
  try {
    await adminLogin(payload);
    expect(postSpy).toHaveBeenCalledWith('/api/app-login', payload);
  } finally {
    postSpy.mockRestore();
  }
});

test.each([
  ['/api/app-login', true],
  ['/api/verify-otp', true],
  ['/api/app-verify-loan-otp', true],
  ['/api/loan/details/current', false],
])('401 from %s preserves operator session: %s', async (url, preserveSession) => {
  await setToken('operator-token');
  await expect(apiClient.request({
    url,
    adapter: async config => {
      throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401, statusText: 'Unauthorized', headers: {}, config, data: {},
      });
    },
  })).rejects.toThrow('Unauthorized');
  expect(await getToken()).toBe(preserveSession ? 'operator-token' : null);
});


test.each([
  {phone: '9876543210', alternatePhone: '9123456789', expected: '9876543210'},
  {phone: null, alternatePhone: '8585748596', expected: '8585748596'},
  {phone: '', alternatePhone: '+91 85857 48596', expected: '8585748596'},
  {phone: 'invalid', alternatePhone: '9123456789', expected: '9123456789'},
  {phone: null, alternatePhone: null, expected: null},
])('admin watermark resolves phone=$phone and alternatePhone=$alternatePhone', async ({phone, alternatePhone, expected}) => {
  await saveAdminSession('admin-token', {id: 1, userType: 'admin', phone, alternatePhone});
  expect(getLoginMobileSnapshot()).toBe(expected);
  await setUserProfile({phone: '9999999999'});
  await clearApplicationData();
  expect(getLoginMobileSnapshot()).toBe(expected);
  publishLoginMobile(null);
  expect(await restoreLoginMobile()).toBe(expected);
});

test('restores an existing admin session from alternatePhone when its watermark cache is missing', async () => {
  await setToken('admin-token');
  await AsyncStorage.setItem('@wemanipur/admin_profile', JSON.stringify({id: 1, userType: 'admin', phone: null, alternatePhone: '8585748596'}));
  expect(await restoreLoginMobile()).toBe('8585748596');
  expect(getLoginMobileSnapshot()).toBe('8585748596');
});

test('the stored admin profile cannot restore a watermark after session removal', async () => {
  await saveAdminSession('admin-token', {id: 1, userType: 'admin', alternatePhone: '8585748596'});
  await removeToken();
  expect(await restoreLoginMobile()).toBeNull();
  expect(getLoginMobileSnapshot()).toBeNull();
});

test('switching admins replaces the previous watermark instead of keeping an applicant number', async () => {
  await saveAdminSession('first-token', {id: 1, userType: 'admin', alternatePhone: '8585748596'});
  await setUserProfile({phone: '9999999999'});
  await saveAdminSession('second-token', {id: 2, userType: 'admin', phone: '9876543210'});
  expect(getLoginMobileSnapshot()).toBe('9876543210');
  await saveAdminSession('third-token', {id: 3, userType: 'admin', phone: null, alternatePhone: null});
  expect(getLoginMobileSnapshot()).toBeNull();
});

test('photo previews hide root and modal watermarks, then restore the signed-in number on close', async () => {
  await saveAdminSession('admin-token', {id: 1, userType: 'admin', alternatePhone: '9876543210'});
  const screen = (previewVisible: boolean) => (
    <>
      <AccountWatermark />
      <AccountModal visible />
      <AccountModal visible={previewVisible} showWatermark={false} />
    </>
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  try {
    await act(async () => {renderer = TestRenderer.create(screen(false));});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'}).length).toBeGreaterThan(0);
    await act(async () => {renderer.update(screen(true));});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'})).toHaveLength(0);
    expect(getLoginMobileSnapshot()).toBe('9876543210');
    await act(async () => {renderer.update(screen(false));});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'}).length).toBeGreaterThan(0);
  } finally {
    await act(async () => {renderer.unmount();});
  }
});

test('overlapping previews keep the watermark hidden until both are closed', async () => {
  await setLoginMobile('9876543210');
  const screen = (firstVisible: boolean, secondVisible: boolean) => (
    <>
      <AccountWatermark />
      <AccountModal visible={firstVisible} showWatermark={false} />
      <AccountModal visible={secondVisible} showWatermark={false} />
    </>
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  try {
    await act(async () => {renderer = TestRenderer.create(screen(true, true));});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'})).toHaveLength(0);
    await act(async () => {renderer.update(screen(false, true));});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'})).toHaveLength(0);
    await act(async () => {renderer.update(screen(false, false));});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'}).length).toBeGreaterThan(0);
  } finally {
    await act(async () => {renderer.unmount();});
  }
});

test('navigating away from an open preview restores the watermark', async () => {
  await setLoginMobile('9876543210');
  let renderer!: TestRenderer.ReactTestRenderer;
  try {
    await act(async () => {
      renderer = TestRenderer.create(<><AccountWatermark /><AccountModal visible showWatermark={false} /></>);
    });
    expect(renderer.root.findAllByProps({testID: 'account-watermark'})).toHaveLength(0);
    await act(async () => {renderer.update(<><AccountWatermark /></>);});
    expect(renderer.root.findAllByProps({testID: 'account-watermark'}).length).toBeGreaterThan(0);
  } finally {
    await act(async () => {renderer.unmount();});
  }
});


test('loan OTP verification encrypts loan ID, phone and a six-digit OTP without legacy fallback', async () => {
  const payload = {loanId: 'f0ce1d52-7f14-4d1b-b601-348f641a87e6', phone: '9876543210', otp: '012345'};
  const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({data: {success: true}});
  const fetchSpy = jest.spyOn(globalThis, 'fetch');
  try {
    expect(await verifyLoanOtp(payload)).toEqual({success: true});
    expect(postSpy).toHaveBeenCalledWith('/api/app-verify-loan-otp', {
      data: expect.stringMatching(/^[0-9a-f]{32}:[0-9a-f]+$/),
    });
    const requestBody = postSpy.mock.calls[0][1] as {data: string};
    expect(JSON.parse(decryptAes256Cbc(requestBody.data))).toEqual(payload);
    postSpy.mockRejectedValueOnce(new Error('Network unavailable'));
    await expect(verifyLoanOtp(payload)).rejects.toThrow('Network unavailable');
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    postSpy.mockRestore();
    fetchSpy.mockRestore();
  }
});
