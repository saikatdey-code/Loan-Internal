import React, {useLayoutEffect} from 'react';
import {Modal, ModalProps, StyleSheet, View} from 'react-native';
import AccountWatermark from './AccountWatermark';
import {suppressWatermark} from '../state/watermarkVisibility';

interface AccountModalProps extends ModalProps {
  /** Hide all watermark layers while an image or document preview is visible. */
  showWatermark?: boolean;
}

// Native modals use another window, so the app's root overlay cannot cover them.
const AccountModal: React.FC<AccountModalProps> = ({
  children,
  showWatermark = true,
  visible = true,
  ...props
}) => {
  useLayoutEffect(() => {
    if (visible && !showWatermark) return suppressWatermark();
  }, [visible, showWatermark]);

  return (
    <Modal {...props} visible={visible}>
      <View style={styles.container} collapsable={false}>
        {children}
        {showWatermark && <AccountWatermark />}
      </View>
    </Modal>
  );
};
const styles = StyleSheet.create({container: {flex: 1}});
export default AccountModal;
