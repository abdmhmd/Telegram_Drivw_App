import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL, authApi } from '../api';
import useStore from '../store/useStore';

export default function LoginScreen({ navigation }) {
  const setAuth = useStore((state) => state.setAuth);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const handleLogin = async () => {
    const value = phone.trim();
    if (!value) {
      setError('Please enter your phone number.');
      return;
    }
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const res = await authApi.login({ phone: value });
      await setAuth(res.data.token, res.data.phone);
    } catch (err) {
      console.log('[login] error', {
        code: err.code,
        message: err.message,
        status: err.response?.status,
        data: err.response?.data,
        baseURL: API_BASE_URL,
      });
      const status = err.response?.status;
      const message = err.response?.data?.error || err.message || 'Login failed. Please try again.';
      setError(message);
      if (status === 404) setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#09090b' }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="items-center mb-8">
            <View className="w-16 h-16 rounded-2xl bg-brand-500 items-center justify-center mb-4">
              <Ionicons name="cloud" size={32} color="#09090b" />
            </View>
            <Text className="text-white text-2xl font-bold">Telegram Drive</Text>
            <Text className="text-zinc-400 text-sm mt-1">Your personal cloud storage on Telegram</Text>
          </View>

          <View className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
            <Text className="text-white text-lg font-semibold">Welcome back</Text>
            <Text className="text-zinc-400 text-sm mt-1 mb-4">
              Sign in with the phone number linked to your account.
            </Text>

            <Text className="text-zinc-400 text-sm mb-1.5">Phone number</Text>
            <TextInput
              className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-base"
              placeholder="+1234567890"
              placeholderTextColor="#71717a"
              keyboardType="phone-pad"
              autoCapitalize="none"
              autoCorrect={false}
              value={phone}
              onChangeText={(value) => {
                setPhone(value);
                if (error) {
                  setError('');
                  setNotFound(false);
                }
              }}
              editable={!loading}
              returnKeyType="go"
              onSubmitEditing={handleLogin}
            />

            {error ? <Text className="text-red-400 text-sm mt-3">{error}</Text> : null}

            <Pressable
              onPress={handleLogin}
              disabled={loading}
              className={`mt-5 rounded-xl py-3.5 items-center justify-center flex-row ${loading ? 'bg-brand-500/60' : 'bg-brand-500 active:bg-brand-600'}`}
            >
              {loading ? <ActivityIndicator color="#09090b" /> : null}
              <Text className={`text-zinc-950 font-bold text-base ${loading ? 'ml-2' : ''}`}>
                {loading ? 'Signing in…' : 'Login'}
              </Text>
            </Pressable>

            {notFound ? (
              <Pressable className="mt-4 items-center" onPress={() => navigation.navigate('Setup')}>
                <Text className="text-brand-500 text-sm font-medium">Set up a new account</Text>
              </Pressable>
            ) : null}
          </View>

          <View className="flex-row items-center justify-center mt-6">
            <Text className="text-zinc-500 text-sm">New here? </Text>
            <Pressable onPress={() => navigation.navigate('Setup')}>
              <Text className="text-brand-500 text-sm font-semibold">Set up new account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
