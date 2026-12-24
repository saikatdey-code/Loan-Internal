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
} from '../src/services/storage';
import apiClient from '../src/api/client';
import { checkInternetConnection } from '../src/utils/network';
import { getAadhaarDetails, sendPhoneOtp, verifyOtp } from '../src/api/auth';
import { API_BASE_URL, API_HEADERS } from '../src/api/config';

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
    await setLoginMobile('9876543210');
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
  await setLoginMobile('9876543210');
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<AccountModal visible />);
  });
  expect(
    renderer.root.findByProps({ testID: 'account-watermark' }),
  ).toBeDefined();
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
  expect(headers.appId).toBe(API_HEADERS.appId);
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
  '%s fetch fallback includes the shared appId header',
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
      expect(fetchSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
        headers: expect.objectContaining({ appId: API_HEADERS.appId }),
      }));
    } finally {
      requestSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  },
);
