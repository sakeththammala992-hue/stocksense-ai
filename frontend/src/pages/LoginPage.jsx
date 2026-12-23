import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, User, ArrowRight, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@stocksense.ai', pass: 'Admin@123', desc: 'Full system access' },
  { role: 'Manager', email: 'manager@stocksense.ai', pass: 'Manager@123', desc: 'Products, batches & POs' },
  { role: 'Staff', email: 'staff@stocksense.ai', pass: 'Staff@123', desc: 'Movements & FEFO issues' },
  { role: 'Viewer', email: 'viewer@stocksense.ai', pass: 'Viewer@123', desc: 'Read-only analytics' },
];

export function LoginPage() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('admin@stocksense.ai');
  const [password, setPassword] = useState('Admin@123');
  const [submitting, setSubmitting] = useState(false);
  const { login, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        toast.success('Welcome back to StockSense AI.');
      } else {
        await register({ name, email, password });
        toast.success('Account created successfully.');
      }
      navigate('/');
    } catch (err) {
      toast.error(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50">
      {/* Left Enterprise Hero */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-12 text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-blue-400/10 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">StockSense AI</p>
            <p className="text-xs uppercase tracking-widest text-sky-300">Inventory Control Engine</p>
          </div>
        </div>

        <div className="relative space-y-6 max-w-lg">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3.5 py-1.5 text-xs font-medium text-sky-200">
            <Sparkles className="h-3.5 w-3.5" /> AI-Powered Replenishment & FEFO Expiry Engine
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Zero Stockouts. Minimal Wastage. Smarter Purchasing.
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            Monitor batch-level expiry dates, enforce FEFO stock rotation, forecast product demand using Scikit-learn ML models, and automate Safety Stock, ROP, and EOQ purchase recommendations in real time.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4">
            {[
              { label: 'FEFO Blocking', val: '100%', sub: 'Expired safety' },
              { label: 'ML Models', val: '3', sub: 'Auto-evaluated' },
              { label: 'RBAC Roles', val: '4', sub: 'JWT secured' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-2xl font-bold text-white">{item.val}</p>
                <p className="text-xs font-semibold text-sky-300 mt-0.5">{item.label}</p>
                <p className="text-[11px] text-slate-400">{item.sub}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-slate-400">
          StockSense AI Enterprise Platform · React · Node.js · MongoDB · Python Scikit-learn
        </p>
      </div>

      {/* Right Login Card */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-3 justify-center mb-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold text-navy-950">StockSense AI</span>
          </div>

          <div className="card p-7 sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-900">
                {mode === 'login' ? 'Sign in to workspace' : 'Create an account'}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {mode === 'login'
                  ? 'Access live inventory analytics, FEFO control, and AI forecasts.'
                  : 'New self-registered accounts receive Viewer access by default.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="label">Full Name</label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      className="input pl-10"
                      placeholder="Alex Morgan"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="label">Email Address</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    className="input pl-10"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="label">Password</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    className="input pl-10"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-3 mt-2">
                {submitting ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Create Account'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-5 text-center">
              <button
                onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                className="text-xs font-semibold text-navy-700 hover:text-navy-900"
              >
                {mode === 'login' ? "Don't have an account? Register" : 'Already have an account? Sign in'}
              </button>
            </div>
          </div>

          {mode === 'login' && (
            <div className="card p-4 bg-white/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                Demo Role Quick-Fill (Sample Accounts)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.pass);
                    }}
                    className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-navy-50 hover:border-navy-200 px-3 py-2 text-left transition"
                  >
                    <p className="text-xs font-bold text-navy-900">{acc.role}</p>
                    <p className="text-[10px] text-slate-500 truncate">{acc.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
