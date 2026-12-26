import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';
import type { KeyboardEvent } from 'react-native';
import LoginScreen from '../src/screens/auth/LoginScreen';

jest.mock('../src/api', () => ({ adminLogin: jest.fn() }));
jest.mock('../src/services/storage', () => ({ saveAdminSession: jest.fn() }));
jest.mock('../src/components', () => ({
  Logo: () => null,
  useToast: () => ({ success: jest.fn(), error: jest.fn() }),
}));

let renderer: TestRenderer.ReactTestRenderer;
let keyboardShown: Array<(event: KeyboardEvent) => void>;
let keyboardHidden: Array<(event: KeyboardEvent) => void>;
let viewportHeight: number;
let inputTop: number;
const scrollTo = jest.fn();

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  keyboardShown = [];
  keyboardHidden = [];
  viewportHeight = 740;
  inputTop = 420;
  jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined);
  jest
    .spyOn(Keyboard, 'isVisible')
    .mockImplementation(() => Boolean(Keyboard.metrics()?.height));
  jest.spyOn(Keyboard, 'addListener').mockImplementation((event, callback) => {
    if (event === 'keyboardDidShow') keyboardShown.push(callback);
    if (event === 'keyboardDidHide') keyboardHidden.push(callback);
    return { remove: jest.fn() };
  });
  await act(async () => {
    renderer = TestRenderer.create(<LoginScreen />);
  });
  const scroll = renderer.root.findByType(ScrollView).instance;
  scroll.measureInWindow = (callback: (...args: number[]) => void) =>
    callback(0, 30, 360, viewportHeight);
  scroll.scrollTo = scrollTo;
  for (const input of renderer.root.findAllByType(TextInput)) {
    input.instance.measureInWindow = (callback: (...args: number[]) => void) =>
      callback(24, inputTop, 312, 52);
  }
});

afterEach(async () => {
  await act(async () => {
    renderer.unmount();
  });
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const focus = async (testID = 'admin-password') => {
  await act(async () => {
    renderer.root.findByProps({ testID }).props.onFocus();
    jest.advanceTimersByTime(20);
  });
};

const showKeyboard = async (height = 350) => {
  viewportHeight = height;
  jest
    .mocked(Keyboard.metrics)
    .mockReturnValue({ screenX: 0, screenY: 400, width: 360, height: 400 });
  await act(async () => {
    keyboardShown[keyboardShown.length - 1]({
      endCoordinates: Keyboard.metrics(),
    } as KeyboardEvent);
    jest.advanceTimersByTime(20);
  });
};

test('a field hidden by the Android keyboard scrolls into the visible viewport after keyboard opening', async () => {
  await focus();
  expect(scrollTo).not.toHaveBeenCalled();
  await showKeyboard();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 116, animated: true });
});

test('switching fields above the keyboard preserves the current scroll position', async () => {
  inputTop = 200;
  await showKeyboard();
  const scroll = renderer.root.findByType(ScrollView);
  await act(async () => {
    scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 100 } } });
  });
  await focus('admin-identifier');
  expect(scrollTo).not.toHaveBeenCalled();
  inputTop = 420;
  await focus('admin-password');
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 216, animated: true });
});

test('layout changes during manual keyboard scrolling do not snap the page back to the input', async () => {
  await focus();
  const scroll = renderer.root.findByType(ScrollView);
  await act(async () => {
    scroll.props.onScrollBeginDrag();
  });
  await showKeyboard();
  await act(async () => {
    scroll.props.onLayout({
      nativeEvent: { layout: { height: viewportHeight } },
    });
    jest.advanceTimersByTime(20);
    scroll.props.onScrollEndDrag();
    scroll.props.onMomentumScrollBegin();
    scroll.props.onLayout({
      nativeEvent: { layout: { height: viewportHeight } },
    });
    jest.advanceTimersByTime(20);
    scroll.props.onMomentumScrollEnd();
  });
  expect(scrollTo).not.toHaveBeenCalled();
  // Refocusing after the user stops scrolling restores input visibility.
  await focus();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 116, animated: true });
});

test('focusing an input without an open keyboard never scrolls the page', async () => {
  inputTop = 730;
  await focus();
  expect(scrollTo).not.toHaveBeenCalled();
});

test('an input fully visible just above the keyboard does not move', async () => {
  inputTop = 320;
  await focus();
  await showKeyboard();
  expect(scrollTo).not.toHaveBeenCalled();
});

test('keyboard dismissal cancels a pending scroll instead of moving the form', async () => {
  await focus();
  await act(async () => {
    jest
      .mocked(Keyboard.metrics)
      .mockReturnValue({ screenX: 0, screenY: 400, width: 360, height: 400 });
    keyboardShown[keyboardShown.length - 1]({
      endCoordinates: Keyboard.metrics(),
    } as KeyboardEvent);
    jest.mocked(Keyboard.metrics).mockReturnValue(undefined);
    keyboardHidden[keyboardHidden.length - 1]({} as KeyboardEvent);
    jest.advanceTimersByTime(20);
  });
  expect(scrollTo).not.toHaveBeenCalled();
});

test.each([
  { height: 740, overlap: 370 },
  { height: 350, overlap: 0 },
])(
  'keyboard scroll space follows the actual viewport overlap (height=$height)',
  async ({ height, overlap }) => {
    inputTop = 200;
    await focus();
    await showKeyboard(height);
    const spacer = renderer.root.findByProps({
      testID: 'login-keyboard-spacer',
    });
    expect(StyleSheet.flatten(spacer.props.style).height).toBe(overlap);
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => {
      jest.mocked(Keyboard.metrics).mockReturnValue(undefined);
      keyboardHidden[keyboardHidden.length - 1]({} as KeyboardEvent);
    });
    expect(
      StyleSheet.flatten(
        renderer.root.findByProps({ testID: 'login-keyboard-spacer' }).props
          .style,
      ).height,
    ).toBe(0);
  },
);
