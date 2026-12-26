import { Platform } from 'react-native';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import apiClient from '../src/api/client';
import {
  updatePersonalDetails,
  submitSHGDetails,
  submitAddressDetails,
  submitIncomeDetails,
  submitEconomicActivityDetails,
  submitDeclarationDetails,
  getLoanDetailsAuth,
} from '../src/api/loan';
import { clearAll, saveAdminSession, getToken } from '../src/services/storage';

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

// Axios captures FormData at import time; initialize the native implementation first.
jest.mock('axios', () => {
  Object.defineProperty(globalThis, 'FormData', {
    value: jest.requireActual('react-native/Libraries/Network/FormData').default,
    configurable: true,
    writable: true,
  });
  return jest.requireActual('axios');
});

const originalAdapter = apiClient.defaults.adapter;
const loanId = 'current-application';
const backendResponse = {
  success: true,
  message: 'Saved',
  data: { id: loanId },
};
const personalPayload = {
  loanId,
  name: 'Applicant',
  dob: '1998-08-23',
  category: 'General',
  phone: '9876543210',
  email: 'applicant@example.com',
  photo: { uri: 'file:///photo.png', fileName: 'photo.png', type: 'image/png' },
};
const shgPayload = {
  loanId,
  shgName: 'SHG',
  shgId: 'shg123',
  dateOfFormation: '2026-12-08',
  certificate: {
    uri: 'file:///certificate.png',
    fileName: 'certificate.png',
    type: 'image/png',
  },
  bankCopy: {
    uri: 'file:///bank.png',
    fileName: 'bank.png',
    type: 'image/png',
  },
};

let requests: InternalAxiosRequestConfig[];
beforeEach(async () => {
  requests = [];
  await clearAll();
  await saveAdminSession('operator-token', { id: 1, userType: 'subAdmin' });
  apiClient.defaults.adapter = (async config => {
    requests.push(config);
    return {
      data: backendResponse,
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    };
  }) as AxiosAdapter;
});
afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
  jest.restoreAllMocks();
});

const formFields = (request: InternalAxiosRequestConfig) =>
  Object.fromEntries(
    request.data
      .getParts()
      .map(
        (part: {
          fieldName: string;
          string?: string;
          uri?: string;
          name?: string;
          type?: string;
        }) => [
          part.fieldName,
          part.uri
            ? { uri: part.uri, name: part.name, type: part.type }
            : part.string,
        ],
      ),
  );

const expectAuthenticatedPost = (url: string) => {
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ url, method: 'post' });
  expect(requests[0].headers.Authorization).toBe('Bearer operator-token');
};

test.each(['ios', 'android'] as const)(
  'personal details use the new authenticated multipart contract on %s',
  async os => {
    jest.replaceProperty(Platform, 'OS', os);
    expect(await updatePersonalDetails(personalPayload)).toEqual(
      backendResponse,
    );
    expectAuthenticatedPost('/api/app-loan/personal-details');
    expect(requests[0].headers['Content-Type']).toBe('multipart/form-data');
    expect(formFields(requests[0])).toEqual({
      ...personalPayload,
      photo: {
        uri: os === 'ios' ? '/photo.png' : 'file:///photo.png',
        name: 'photo.png',
        type: 'image/png',
      },
    });
    expect(await getToken()).toBe('operator-token');
  },
);

test.each(['ios', 'android'] as const)(
  'SHG submits both files and the supplied fields on %s',
  async os => {
    jest.replaceProperty(Platform, 'OS', os);
    expect(await submitSHGDetails(shgPayload)).toEqual(backendResponse);
    expectAuthenticatedPost('/api/app-loan/shg');
    expect(requests[0].headers['Content-Type']).toBe('multipart/form-data');
    expect(formFields(requests[0])).toEqual({
      loanId,
      shgName: 'SHG',
      shgId: 'shg123',
      dateOfFormation: '2026-12-08',
      certificate: {
        uri: os === 'ios' ? '/certificate.png' : 'file:///certificate.png',
        name: 'certificate.png',
        type: 'image/png',
      },
      bankCopy: {
        uri: os === 'ios' ? '/bank.png' : 'file:///bank.png',
        name: 'bank.png',
        type: 'image/png',
      },
    });
  },
);

const jsonCases = [
  {
    name: 'address',
    url: '/api/app-loan/address-details',
    payload: {
      loanId,
      district: '1',
      locality: 'Kolkata',
      panchayat: 'Kolkata',
    },
    submit: submitAddressDetails,
  },
  {
    name: 'income',
    url: '/api/app-loan/details',
    payload: { loanId, familyIncome: '4', otherFamilyIncome: null },
    submit: submitIncomeDetails,
  },
  {
    name: 'economic activity',
    url: '/api/app-loan/details',
    payload: {
      loanId,
      economicActivity: '18',
      otherEconomicGroup: null,
      descriptionOfProposedActivity: '',
    },
    submit: submitEconomicActivityDetails,
  },
  {
    name: 'declaration',
    url: '/api/app-loan/details',
    payload: {
      loanId,
      declearedName: 'Applicant',
      declearedGuardianName: 'Guardian',
      declaration: true,
      noObjection: true,
    },
    submit: submitDeclarationDetails,
  },
];
test.each(jsonCases)(
  '$name sends its exact JSON payload to $url',
  async ({ url, payload, submit }) => {
    expect(await submit(payload as never)).toEqual(backendResponse);
    expectAuthenticatedPost(url);
    expect(requests[0].headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(requests[0].data)).toEqual(payload);
  },
);

test.each([
  ...jsonCases.map(({ name, submit, payload }) => ({
    name,
    run: () => submit(payload as never),
  })),
  { name: 'personal', run: () => updatePersonalDetails(personalPayload) },
  { name: 'SHG', run: () => submitSHGDetails(shgPayload) },
])(
  '$name propagates a network failure without retrying a legacy endpoint or localhost',
  async ({ run }) => {
    const failure = Object.assign(new Error('Network unavailable'), {
      code: 'ERR_NETWORK',
    });
    apiClient.defaults.adapter = async config => {
      requests.push(config);
      throw failure;
    };
    await expect(run()).rejects.toBe(failure);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toMatch(/^\/api\/app-loan\//);
    expect(await getToken()).toBe('operator-token');
  },
);

test('loan retrieval continues to use its existing endpoint', async () => {
  await getLoanDetailsAuth(loanId);
  expect(requests[0].url).toBe(`/api/loan/details/${loanId}`);
});
