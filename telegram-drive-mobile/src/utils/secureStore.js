import * as SecureStore from 'expo-secure-store';

// Keys must be alphanumeric plus ".-_" for SecureStore.
export const STORAGE_KEYS = {
  TOKEN: 'token',
  PHONE: 'phone',
};

export async function getItem(key, options) {
  try {
    return await SecureStore.getItemAsync(key, options);
  } catch (err) {
    console.warn(`[secureStore] getItem(${key}) failed:`, err?.message);
    return null;
  }
}

export async function setItem(key, value, options) {
  try {
    await SecureStore.setItemAsync(key, String(value), options);
    return true;
  } catch (err) {
    console.warn(`[secureStore] setItem(${key}) failed:`, err?.message);
    return false;
  }
}

export async function deleteItem(key, options) {
  try {
    await SecureStore.deleteItemAsync(key, options);
    return true;
  } catch (err) {
    console.warn(`[secureStore] deleteItem(${key}) failed:`, err?.message);
    return false;
  }
}

export const getToken = () => getItem(STORAGE_KEYS.TOKEN);
export const setToken = (token) => setItem(STORAGE_KEYS.TOKEN, token);
export const deleteToken = () => deleteItem(STORAGE_KEYS.TOKEN);

export const getPhone = () => getItem(STORAGE_KEYS.PHONE);
export const setPhone = (phone) => setItem(STORAGE_KEYS.PHONE, phone);
export const deletePhone = () => deleteItem(STORAGE_KEYS.PHONE);

export async function getAuth() {
  const [token, phone] = await Promise.all([getToken(), getPhone()]);
  return { token, phone };
}

export async function saveAuth(token, phone) {
  await Promise.all([setToken(token), setPhone(phone)]);
}

export async function clearAuth() {
  await Promise.all([deleteToken(), deletePhone()]);
}
