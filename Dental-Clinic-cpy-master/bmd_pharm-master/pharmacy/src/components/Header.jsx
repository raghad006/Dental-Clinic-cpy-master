// components/Header.jsx
import React, { useState, useRef, useEffect } from "react";
import { Bell, Search, LogOut, User, Settings, HelpCircle, MapPin } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";

const Header = () => {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef  = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  // Read branch from sessionStorage (set by PharmacyLogin)
  const branchName = sessionStorage.getItem('pharmacy_branch_name') || 'Pharmacy';
  const branchId   = sessionStorage.getItem('pharmacy_branch')      || '';

  const handleLogout = () => {
    setShowMenu(false);
    sessionStorage.removeItem('pharmacy_branch');
    sessionStorage.removeItem('pharmacy_branch_name');
    navigate('/login');
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getPageTitle = () => {
    const map = {
      '/dashboard':    'Dashboard',
      '/inventory':    'Inventory Management',
      '/inventory/add':'Add New Medicine',
      '/orders':       'Orders Management',
      '/suppliers':    'Suppliers',
      '/pharmacist':   'Pharmacist View',
      '/clinics':      'Connected Clinics',
    };
    if (location.pathname.startsWith('/orders/')) return 'Order Details';
    return map[location.pathname] || 'Dashboard';
  };

  return (
    <header className="fixed top-0 left-56 right-0 h-20 z-40 bg-gradient-to-r from-blue-800 to-blue-900 shadow-lg border-b border-blue-700 flex items-center justify-between px-6">

      {/* Left — page title + branch badge */}
      <div>
        <h1 className="text-xl font-semibold text-white">{getPageTitle()}</h1>
        <div className="flex items-center gap-2 mt-0.5">
          <p className="text-sm text-blue-200">
            {new Date().toLocaleDateString('en-US', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}
          </p>
          {branchName && (
            <span className="flex items-center gap-1 bg-blue-700/60 border border-blue-500 text-blue-100 text-xs font-bold px-2 py-0.5 rounded-full">
              <MapPin size={10} /> {branchName}
            </span>
          )}
        </div>
      </div>

      {/* Search */}
      <div className="flex-1 max-w-md mx-8">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-300" />
          <input
            type="text"
            placeholder="Search medicines, orders, patients..."
            className="w-full py-2 pl-10 pr-4 bg-blue-700/30 border border-blue-600 rounded-lg text-sm text-white placeholder-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
        </div>
      </div>

      {/* Right — notifications + user menu */}
      <div className="flex items-center gap-3">
        <button className="relative p-2 rounded-lg hover:bg-white/10 transition-colors">
          <Bell className="w-5 h-5 text-blue-200" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-400 rounded-full" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setShowMenu(p => !p)}
            className="flex items-center gap-3 pl-3 pr-2 py-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <div className="w-8 h-8 rounded-full bg-gradient-to-r from-blue-400 to-blue-500 flex items-center justify-center shadow-lg">
              <User className="w-4 h-4 text-white" />
            </div>
            <div className="text-left">
              <p className="text-sm font-medium text-white">{branchName}</p>
              <p className="text-xs text-blue-300">Pharmacist</p>
            </div>
          </button>

          {showMenu && (
            <div className="absolute right-0 mt-2 w-56 bg-gradient-to-b from-blue-800 to-blue-900 rounded-xl shadow-2xl border border-blue-700 overflow-hidden z-50">
              <div className="p-4 border-b border-blue-700">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-300" />
                  <div>
                    <p className="text-sm font-semibold text-white">{branchName}</p>
                    <p className="text-xs text-blue-300">Active Branch</p>
                  </div>
                </div>
              </div>
              <div className="py-2">
                <button
                  onClick={() => { setShowMenu(false); navigate('/settings'); }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-blue-200 hover:bg-blue-700 transition-colors"
                >
                  <Settings className="w-4 h-4 text-blue-300" /> Settings
                </button>
                <button
                  onClick={() => setShowMenu(false)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-blue-200 hover:bg-blue-700 transition-colors"
                >
                  <HelpCircle className="w-4 h-4 text-blue-300" /> Help & Support
                </button>
              </div>
              <div className="border-t border-blue-700">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-300 hover:bg-red-900/30 transition-colors"
                >
                  <LogOut className="w-4 h-4 text-red-300" /> Switch Branch
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;