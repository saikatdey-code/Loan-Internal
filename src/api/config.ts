/**
 * API Configuration Constants
 */

export const API_BASE_URL = 'https://api.wemanipur.com';  // production
// export const API_BASE_URL = 'https://dev-new-api.wemanipur.com'; // development

export const API_ENDPOINTS = {
  ADMIN_LOGIN: '/api/app-login',
  APPLICANT_LOGIN: '/api/applicant/login',
  RESEND_OTP: '/api/resend-otp',
  SEND_PHONE_OTP: '/api/send-phone-otp',
  VERIFY_OTP: '/api/verify-otp',
  VERIFY_LOAN_OTP: '/api/app-verify-loan-otp',
  VERIFY_AADHAAR: '/api/verify-aadhaar',
  AADHAAR_DETAILS: '/api/aadhaar-details',
  OCCUPATION: '/api/occupation',
  APP_LOAN_DETAILS: '/api/app-loan/details',
  LOAN_DETAILS_AUTH: (loanId: string) => `/api/loan/details/${loanId}`,
  LOAN_DETAILS_UNAUTH: (loanId: string) => `/api/loan/details/${loanId}/unauth`,
  APP_LOAN_PERSONAL_DETAILS: '/api/app-loan/personal-details',
  APP_LOAN_SHG: '/api/app-loan/shg',
  APP_LOAN_ADDRESS_DETAILS: '/api/app-loan/address-details',
  LOAN_LIST: '/api/loan/list',
  NOTIFICATION_LIST: '/api/notification/list',
  FRONTEND_DELETE_USER: '/api/user/frontend-delete',
  ASSISTANCE_DATA: '/api/assistance-data',
  DISTRICT: (stateCode: string) => `/api/district?stateCode=${stateCode}`,
} as const;
