import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

// Branch credentials — simple demo auth, no backend needed
const BRANCHES = {
  october: {
    id:       'october',
    name:     'October Branch',
    address:  '6th of October City, Giza',
    password: 'oct2024',
    color:    'from-blue-600 to-blue-800',
    emoji:    '🏥',
  },
  zayed: {
    id:       'zayed',
    name:     'Sheikh Zayed Branch',
    address:  'Sheikh Zayed City, Giza',
    password: 'zayed2024',
    color:    'from-emerald-600 to-emerald-800',
    emoji:    '🏨',
  },
};

export default function PharmacyLogin() {
  const navigate = useNavigate();
  const [selectedBranch, setSelectedBranch] = useState('');
  const [password, setPassword]             = useState('');
  const [error, setError]                   = useState('');
  const [loading, setLoading]               = useState(false);

  const handleLogin = (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    setTimeout(() => {
      const branch = BRANCHES[selectedBranch];
      if (!branch) { setError('Please select a branch.'); setLoading(false); return; }
      if (password !== branch.password) { setError('Incorrect password.'); setLoading(false); return; }

      // Store branch in sessionStorage so it persists across page refreshes
      sessionStorage.setItem('pharmacy_branch', selectedBranch);
      sessionStorage.setItem('pharmacy_branch_name', branch.name);
      navigate('/pharmacist');
    }, 400);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 to-blue-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">

        {/* Logo / title */}
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">💊</div>
          <h1 className="text-3xl font-black text-slate-800">Pharmacy Portal</h1>
          <p className="text-slate-500 mt-1">Sign in to your branch</p>
        </div>

        {/* Branch selector cards */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          {Object.values(BRANCHES).map(b => (
            <button
              key={b.id}
              onClick={() => { setSelectedBranch(b.id); setError(''); }}
              className={`p-5 rounded-2xl border-2 text-left transition-all ${
                selectedBranch === b.id
                  ? 'border-blue-500 bg-blue-50 shadow-lg scale-[1.02]'
                  : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50'
              }`}
            >
              <div className="text-3xl mb-2">{b.emoji}</div>
              <p className="font-black text-slate-800 text-sm">{b.name}</p>
              <p className="text-xs text-slate-400 mt-0.5">{b.address}</p>
            </button>
          ))}
        </div>

        {/* Login form */}
        <form onSubmit={handleLogin} className="bg-white rounded-3xl shadow-xl p-8 space-y-5">
          <div>
            <label className="block text-xs font-black text-slate-500 uppercase mb-2">
              Selected Branch
            </label>
            <div className={`p-3 rounded-xl text-sm font-bold ${selectedBranch ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-400'}`}>
              {selectedBranch ? BRANCHES[selectedBranch].name : 'No branch selected'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-black text-slate-500 uppercase mb-2">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={e => { setPassword(e.target.value); setError(''); }}
              placeholder="Enter branch password"
              className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none font-semibold text-slate-800 transition-all"
              required
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-600 font-semibold">
              ⚠ {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !selectedBranch || !password}
            className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-black rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2"
          >
            {loading ? (
              <span className="animate-spin text-xl">⏳</span>
            ) : (
              '🔐 Sign In'
            )}
          </button>

          {/* Demo hint */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700">
            <p className="font-black mb-1">Demo credentials:</p>
            <p>October Branch → <code className="bg-amber-100 px-1 rounded">oct2024</code></p>
            <p>Zayed Branch → <code className="bg-amber-100 px-1 rounded">zayed2024</code></p>
          </div>
        </form>
      </div>
    </div>
  );
}
