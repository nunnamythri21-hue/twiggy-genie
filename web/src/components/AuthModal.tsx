import React, { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { api } from '../api';
import type { Diet, User } from '../types';

const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

interface Props {
  mode: 'login' | 'signup' | 'profile';
  user?: User | null;
  onAuthSuccess?: (token: string, user: User) => void;
  onProfileUpdated?: (user: User) => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<Props> = ({ mode: initialMode, user, onAuthSuccess, onProfileUpdated, onClose }) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'profile'>(initialMode);
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');
  const [diet, setDiet] = useState<Diet>(user?.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens || []);
  const [city, setCity] = useState(user?.city || 'Bengaluru');
  const [address, setAddress] = useState(user?.address || '100 Feet Rd, Indiranagar, Bengaluru');
  const [budget, setBudget] = useState(user?.budget || 500);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onAuthSuccess?.(res.token, res.user);
      } else if (mode === 'signup') {
        const res = await api.signup({ name, email, password, diet, allergens, city, address, budget });
        onAuthSuccess?.(res.token, res.user);
      } else {
        const res = await api.updateProfile({ name, diet, allergens, city, address, budget });
        onProfileUpdated?.(res.user);
        onClose?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await api.login('demo@twiggy.app', 'twiggy123');
      onAuthSuccess?.(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-100 p-6 max-h-[90vh] overflow-y-auto">
        {onClose && (
          <button onClick={onClose} className="absolute right-4 top-4 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-twiggy-500 to-orange-600 flex items-center justify-center text-white text-xl shadow-md">
            🧞
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'profile' ? 'Dining Profile & Guardrails' : mode === 'signup' ? 'Create Twiggy Account' : 'Welcome to Twiggy Genie'}
            </h2>
            <p className="text-xs text-slate-500">Order safely from any AI assistant over MCP</p>
          </div>
        </div>

        {mode !== 'profile' && (
          <div className="flex rounded-xl bg-slate-100 p-1 mb-4">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 py-1.5 text-sm font-semibold rounded-lg transition ${mode === 'login' ? 'bg-white shadow text-twiggy-600' : 'text-slate-500'}`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setError(''); }}
              className={`flex-1 py-1.5 text-sm font-semibold rounded-lg transition ${mode === 'signup' ? 'bg-white shadow text-twiggy-600' : 'text-slate-500'}`}
            >
              Sign Up
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium space-y-1.5">
            <div>{error}</div>
            {mode === 'login' && error.toLowerCase().includes('no account found') && (
              <button
                type="button"
                onClick={() => {
                  if (!name && email.includes('@')) {
                    setName(email.split('@')[0]);
                  }
                  setMode('signup');
                  setError('');
                }}
                className="inline-flex items-center font-bold text-twiggy-700 hover:underline"
              >
                Create account with {email || 'this email'} →
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode !== 'login' && (
            <div>
              <label className="text-xs font-semibold text-slate-600">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
              />
            </div>
          )}

          {mode !== 'profile' && (
            <>
              <div>
                <label className="text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {mode !== 'login' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Default Budget (₹)</label>
                  <input
                    type="number"
                    min={100}
                    max={10000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">Delivery Address</label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-twiggy-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">Diet (enforced in server code)</label>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {(['veg', 'jain', 'eggetarian', 'nonveg'] as Diet[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiet(d)}
                      className={`py-1.5 rounded-lg text-xs font-semibold capitalize border transition ${
                        diet === d
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Restricted Allergens (hard-blocked)
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                        allergens.includes(a)
                          ? 'bg-red-50 border-red-400 text-red-700'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {allergens.includes(a) ? `✕ ${a.replace('_', ' ')}` : a.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 py-2.5 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60 transition"
          >
            {loading ? 'Please wait...' : mode === 'profile' ? 'Save Guardrails' : mode === 'signup' ? 'Create Account' : 'Log In'}
          </button>
        </form>

        {mode !== 'profile' && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={loading}
              className="w-full rounded-xl border border-twiggy-200 bg-twiggy-50 py-2 text-xs font-bold text-twiggy-700 hover:bg-twiggy-100 transition"
            >
              ⚡ Quick Demo Login (Aarav · Veg · No Peanuts · Bengaluru)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
