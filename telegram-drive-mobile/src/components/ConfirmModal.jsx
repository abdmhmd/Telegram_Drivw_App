import AppModal from './AppModal';

export default function ConfirmModal({
  visible,
  title = 'Confirm',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  loadingLabel,
  onConfirm,
  onCancel,
  destructive = true,
  loading = false,
}) {
  return (
    <AppModal
      visible={visible}
      title={title}
      message={message}
      icon={destructive ? 'trash-outline' : 'help-circle-outline'}
      iconColor={destructive ? '#f87171' : '#00FF66'}
      onClose={onCancel}
      dismissible={!loading}
      actions={[
        {
          label: cancelLabel,
          variant: 'ghost',
          onPress: onCancel,
          disabled: loading,
        },
        {
          label: confirmLabel,
          variant: destructive ? 'danger' : 'primary',
          onPress: onConfirm,
          loading,
          loadingLabel,
        },
      ]}
    />
  );
}
