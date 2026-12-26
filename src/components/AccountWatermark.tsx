import React, { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  getLoginMobileSnapshot,
  subscribeLoginMobile,
} from '../state/loginIdentity';

import {
  isWatermarkSuppressed,
  subscribeWatermarkVisibility,
} from '../state/watermarkVisibility';

/** Fixed above content, repeated so a single edge crop does not remove identity. */
const AccountWatermark: React.FC = () => {
  const mobile = useSyncExternalStore(
    subscribeLoginMobile,
    getLoginMobileSnapshot,
  );
  const suppressed = useSyncExternalStore(
    subscribeWatermarkVisibility,
    isWatermarkSuppressed,
  );
  const { width, height } = useWindowDimensions();
  if (!mobile || suppressed) {
    return null;
  }
  // Repeat the mobile number in two columns, with a row roughly every 90 points.
  const columns = 2;
  const rows = Math.max(1, Math.ceil(height / 90));
  return (
    <View
      testID="account-watermark"
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.overlay}
    >
      {Array.from({ length: rows * columns }, (_, index) => (
        <View
          key={index}
          style={[
            styles.tile,
            {
              left: ((index % columns) * width) / columns,
              top: (Math.floor(index / columns) * height) / rows,
              width: width / columns,
              height: height / rows,
            },
          ]}
        >
          <View style={styles.identity}>
            <Text allowFontScaling={false} style={styles.text}>
              {mobile}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 10000,
    elevation: 10000,
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identity: {
    alignItems: 'center',
    transform: [{ rotate: '-28deg' }],
  },
  text: {
    fontSize: 18,
    fontWeight: '700',
    color: 'rgba(60, 72, 82, 0.24)',
    textShadowColor: 'rgba(255, 255, 255, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
    textAlign: 'center',
  },
});

export default AccountWatermark;
