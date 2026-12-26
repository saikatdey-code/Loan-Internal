// Each preview owns a suppression token so overlapping previews restore safely.
const previews = new Set<symbol>();
const listeners = new Set<() => void>();

export const isWatermarkSuppressed = (): boolean => previews.size > 0;

export const subscribeWatermarkVisibility = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const suppressWatermark = (): (() => void) => {
  const token = Symbol('image-preview');
  previews.add(token);
  if (previews.size === 1) listeners.forEach(listener => listener());
  return () => {
    if (previews.delete(token) && previews.size === 0) {
      listeners.forEach(listener => listener());
    }
  };
};
