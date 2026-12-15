import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { authApi } from '../api';
import useStore from '../store/useStore';
import { maskPhone } from '../utils/helpers';
import { Key, Smartphone, Shield, ShieldCheck, ArrowRight, Loader2, QrCode, RefreshCw } from 'lucide-react';

export default function Setup() {
  const navigate = useNavigate();
  const setAuth = useStore((s) => s.setAuth);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ api_id: '', api_hash: '', phone: '', code: '', password: '' });
  const [needPassword, setNeedPassword] = useState(false);
  // LOCAL-DEV-ONLY: QR Login bypass
  const [qrSessionKey, setQrSessionKey] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrStatus, setQrStatus] = useState('');

  // LOCAL-DEV-ONLY: QR Login bypass — poll for scan completion
  useEffect(() => {
    if (!qrSessionKey) return;
    let cancelled = false;
    let timer;

    const poll = async () => {
      try {
        const res = await authApi.qrStatus(qrSessionKey);
        if (cancelled) return;
        const data = res.data;
        if (data.status === 'authorized') {
          toast.success('Welcome back!');
          setAuth(data.token, data.phone);
          navigate('/dashboard');
          return;
        }
        if (data.status === 'error') {
          setError(data.error || 'QR login failed');
          setQrStatus('error');
          return;
        }
        if (data.status === 'expired' || data.status === 'not_found') {
          setError('QR code expired. Please try again.');
          setQrStatus('expired');
          return;
        }
        if (data.token && data.token !== qrToken) {
          setQrToken(data.token);
        }
        setQrStatus('pending');
      } catch {
        // ignore transient polling errors
      }
      if (!cancelled) timer = setTimeout(poll, 2000);
    };

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrSessionKey]);

  // LOCAL-DEV-ONLY: QR Login bypass
  const handleStartQr = async () => {
    if (!form.api_id || !form.api_hash) {
      setError('Enter API ID and API Hash first');
      return;
    }
    setQrLoading(true);
    setError('');
    setQrSessionKey('');
    setQrToken('');
    setQrStatus('');
    try {
      const res = await authApi.qrStart({ api_id: form.api_id, api_hash: form.api_hash });
      setQrSessionKey(res.data.sessionKey);
      setQrToken(res.data.token);
      setQrStatus('pending');
      setStep(3);
    } catch (err) {
      toast.error('Failed to start QR login');
      setError(err.response?.data?.error || 'Failed to start QR login');
    } finally {
      setQrLoading(false);
    }
  };

  const handleSendCode = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await authApi.sendCode({
        api_id: form.api_id,
        api_hash: form.api_hash,
        phone: form.phone,
      });
      toast.success('Code sent to your phone');
      setStep(1);
    } catch (err) {
      toast.error('Failed to send code');
      setError(err.response?.data?.error || 'Failed to send code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await authApi.verifyCode({
        phone: form.phone,
        code: form.code,
      });
      if (res.data.needPassword) {
        setNeedPassword(true);
        setStep(2);
        return;
      }
      toast.success('Welcome back!');
      setAuth(res.data.token, res.data.phone);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to verify code');
      setError(err.response?.data?.error || 'Failed to verify code');
    } finally {
      setLoading(false);
    }
  };

  const handle2FA = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await authApi.verify2FA({
        phone: form.phone,
        password: form.password,
      });
      toast.success('Welcome back!');
      setAuth(res.data.token, res.data.phone);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to verify 2FA password');
      setError(err.response?.data?.error || 'Failed to verify 2FA password');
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
          {step === 0 && (
            <form onSubmit={handleSendCode}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Connect your account</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    <Key className="inline w-3.5 h-3.5 mr-1" />
                    API ID
                  </label>
                  <input
                    type="text"
                    required
                    value={form.api_id}
                    onChange={(e) => setForm({ ...form, api_id: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm sm:text-base"
                    placeholder="From my.telegram.org"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    <Key className="inline w-3.5 h-3.5 mr-1" />
                    API Hash
                  </label>
                  <input
                    type="text"
                    required
                    value={form.api_hash}
                    onChange={(e) => setForm({ ...form, api_hash: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm sm:text-base"
                    placeholder="From my.telegram.org"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    <Smartphone className="inline w-3.5 h-3.5 mr-1" />
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm sm:text-base"
                    placeholder="+1234567890"
                  />
                </div>
              </div>

              {error && <p className="text-red-500 dark:text-red-400 text-sm mt-3">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-5 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 min-h-[44px] text-sm sm:text-base"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Send Code <ArrowRight className="w-4 h-4" />
              </button>

              {/* LOCAL-DEV-ONLY: QR Login bypass */}
              <button
                type="button"
                onClick={handleStartQr}
                disabled={qrLoading}
                className="w-full mt-3 bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 border border-blue-300 dark:border-blue-700 py-2.5 rounded-lg font-medium hover:bg-blue-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 min-h-[44px] text-sm sm:text-base"
              >
                {qrLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
                Login via QR Code (local dev)
              </button>
            </form>
          )}

          {step === 1 && (
            <form onSubmit={handleVerifyCode}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Enter verification code</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Code sent to {maskPhone(form.phone)}</p>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Code</label>
                <input
                  type="text"
                  required
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-center text-lg tracking-widest"
                  placeholder="_ _ _ _ _"
                  autoFocus
                />
              </div>

              {error && <p className="text-red-500 dark:text-red-400 text-sm mt-3">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-5 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 min-h-[44px] text-sm sm:text-base"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Verify <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {needPassword && step === 2 && (
            <form onSubmit={handle2FA}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
                <Shield className="inline w-5 h-5 mr-1" />
                Two-factor authentication
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Enter your 2FA password</p>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm sm:text-base"
                  autoFocus
                />
              </div>

              {error && <p className="text-red-500 dark:text-red-400 text-sm mt-3">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-5 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 min-h-[44px] text-sm sm:text-base"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Verify Password <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* LOCAL-DEV-ONLY: QR Login bypass */}
          {step === 3 && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1 flex items-center gap-2">
                <QrCode className="w-5 h-5" />
                Scan with Telegram
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                Open Telegram on your phone → Settings → Devices → Scan QR Code.
              </p>

              <div className="flex items-center justify-center bg-white rounded-lg p-4 border border-gray-200 dark:border-gray-700">
                {qrToken ? (
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(`tg://login?token=${qrToken}`)}`}
                    alt="Telegram login QR code"
                    width={220}
                    height={220}
                    className={qrStatus === 'expired' || qrStatus === 'error' ? 'opacity-30' : ''}
                  />
                ) : (
                  <div className="w-[220px] h-[220px] flex items-center justify-center text-gray-400">
                    <Loader2 className="w-8 h-8 animate-spin" />
                  </div>
                )}
              </div>

              {qrStatus === 'pending' && (
                <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-3 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Waiting for scan…
                </p>
              )}
              {qrStatus === 'pending' && (
                <p className="text-center text-xs text-gray-400 dark:text-gray-500 mt-1">
                  QR refreshes automatically every few seconds.
                </p>
              )}

              {error && <p className="text-red-500 dark:text-red-400 text-sm mt-3 text-center">{error}</p>}

              {(qrStatus === 'expired' || qrStatus === 'error') && (
                <button
                  type="button"
                  onClick={handleStartQr}
                  className="w-full mt-4 bg-blue-600 text-white py-2.5 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 min-h-[44px] text-sm sm:text-base"
                >
                  <RefreshCw className="w-4 h-4" /> Generate new QR
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setQrSessionKey('');
                  setQrToken('');
                  setQrStatus('');
                  setError('');
                  setStep(0);
                }}
                className="w-full mt-3 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 py-2"
              >
                Back
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-start gap-2 bg-blue-50 dark:bg-brand-900/10 border border-blue-100 dark:border-brand-900/40 rounded-lg p-3 text-xs text-gray-600 dark:text-gray-300">
          <ShieldCheck className="w-4 h-4 text-brand-600 dark:text-brand-400 flex-shrink-0 mt-0.5" />
          <p>
            Your files are securely stored in your personal Telegram &apos;Saved Messages&apos;. We do not store your files on our servers.
          </p>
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
