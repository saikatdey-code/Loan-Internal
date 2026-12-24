// Session identity is separate from editable applicant/contact information.
let mobile: string | null = null;
const listeners = new Set<() => void>();

export const getLoginMobileSnapshot = () => mobile;
export const subscribeLoginMobile = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const publishLoginMobile = (value: string | null) => {
  mobile = value;
  listeners.forEach(listener => listener());
};
