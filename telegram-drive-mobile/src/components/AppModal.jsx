import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const VARIANTS = {
  primary: {
    button: 'bg-brand-500 active:bg-brand-600',
    label: 'text-zinc-950',
    spinner: '#09090b',
  },
  danger: {
    button: 'bg-red-500 active:bg-red-600',
    label: 'text-white',
    spinner: '#ffffff',
  },
  ghost: {
    button: 'bg-zinc-800 active:bg-zinc-700',
    label: 'text-zinc-200',
    spinner: '#e4e4e7',
  },
};

export default function AppModal({
  visible,
  title,
  message,
  icon,
  iconColor = '#00FF66',
  children,
  actions = [],
  onClose,
  dismissible = true,
}) {
  const close = () => {
    if (dismissible) onClose?.();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable className="flex-1 bg-black/70 items-center justify-center px-6" onPress={close}>
        <Pressable
          className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-5"
          onPress={() => {}}
        >
          {icon ? (
            <View className="items-center mb-4">
              <View
                className="w-14 h-14 rounded-full items-center justify-center"
                style={{ backgroundColor: `${iconColor}1f` }}
              >
                <Ionicons name={icon} size={28} color={iconColor} />
              </View>
            </View>
          ) : null}

          {title ? (
            <Text className="text-white text-lg font-semibold text-center">{title}</Text>
          ) : null}

          {message ? (
            <Text className="text-zinc-400 text-sm text-center leading-5 mt-2">{message}</Text>
          ) : null}

          {children ? <View className="mt-4">{children}</View> : null}

          {actions.length > 0 ? (
            <View className="flex-row mt-6">
              {actions.map((action, index) => {
                const variant = VARIANTS[action.variant] || VARIANTS.primary;
                const busy = Boolean(action.disabled || action.loading);
                return (
                  <Pressable
                    key={action.label}
                    onPress={action.onPress}
                    disabled={busy}
                    accessibilityRole="button"
                    className={`flex-1 min-h-[44px] px-4 rounded-xl flex-row items-center justify-center ${
                      variant.button
                    } ${busy ? 'opacity-60' : ''} ${index < actions.length - 1 ? 'mr-3' : ''}`}
                  >
                    {action.loading ? (
                      <ActivityIndicator size="small" color={variant.spinner} />
                    ) : null}
                    <Text className={`font-semibold ${variant.label} ${action.loading ? 'ml-2' : ''}`}>
                      {action.loading ? action.loadingLabel || action.label : action.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
