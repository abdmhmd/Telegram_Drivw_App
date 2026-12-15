import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, Smartphone, Loader2, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import useStore from '../store/useStore';
import { authApi } from '../api';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useStore((s) => s.setAuth);

  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [accountMissing, setAccountMissing] = useState(false);

  const handlePhoneChange = (e) => {
    setPhone(e.target.value);
    if (error) setError('');
    if (accountMissing) setAccountMissing(false);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    const trimmed = phone.trim();
    if (!trimmed) {
      setError('Please enter your phone number.');
      setAccountMissing(false);
      return;
    }

    setLoading(true);
    setError('');
    setAccountMissing(false);
    try {
      const res = await authApi.login({ phone: trimmed });
      setAuth(res.data.token, res.data.phone);
      toast.success('Welcome back!');
      const returnUrl = location.state?.returnUrl;
      const target =
        returnUrl && returnUrl.startsWith('/') && returnUrl !== '/login' && returnUrl !== '/setup'
          ? returnUrl
          : '/dashboard';
      navigate(target, { replace: true });
    } catch (err) {
      const status = err.response?.status;
      if (status === 404) {
        setError('Account not found. Please set up your Telegram Drive first.');
        setAccountMissing(true);
      } else if (status === 400) {
        setError('Please enter a valid phone number.');
      } else {
        setError(err.response?.data?.error || 'Login failed. Please check your connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md mx-auto">
        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-blue-600 rounded-2xl mb-4">
            <svg className="w-7 h-7 sm:w-8 sm:h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
            </svg>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100">Telegram Drive</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm sm:text-base">Your personal cloud storage on Telegram</p>
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-lg dark:shadow-gray-900/50 p-5 sm:p-6">
          <form onSubmit={handleLogin} noValidate>
            <label
              htmlFor="login-phone"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              <Smartphone className="inline w-3.5 h-3.5 mr-1" />
              Phone Number
            </label>
            <input
              id="login-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={handlePhoneChange}
              className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm sm:text-base"
              placeholder="+1234567890"
            />

            {error && (
              <div className="flex items-start gap-2 mt-3 text-red-500 dark:text-red-400 text-sm">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <span>{error}</span>
                  {accountMissing && (
                    <button
                      type="button"
                      onClick={() => navigate('/setup')}
                      className="block mt-1 font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Set up Telegram Drive
                    </button>
                  )}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-5 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 min-h-[44px] text-sm sm:text-base"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Log In <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={() => navigate('/setup')}
              className="w-full flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-gray-500 dark:text-gray-400 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-all min-h-[44px] text-sm"
            >
              New here? Set up Telegram Drive <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 dark:text-gray-500 mt-4">
          Need API credentials?{' '}
          <a href="https://my.telegram.org" target="_blank" rel="noopener noreferrer" className="text-blue-500 dark:text-blue-400 hover:underline">
            Get them here
          </a>
        </p>
      </div>
    </div>
  );
}
