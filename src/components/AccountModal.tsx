import React from 'react';
import { Modal, ModalProps, StyleSheet, View } from 'react-native';
import AccountWatermark from './AccountWatermark';

// Native modals use another window, so the app's root overlay cannot cover them.
const AccountModal: React.FC<ModalProps> = ({ children, ...props }) => (
  <Modal {...props}>
    <View style={styles.container} collapsable={false}>
      {children}
      <AccountWatermark />
    </View>
  </Modal>
);
const styles = StyleSheet.create({ container: { flex: 1 } });
export default AccountModal;
