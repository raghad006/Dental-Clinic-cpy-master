// components/Sidebar.jsx
import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, Package, ShoppingCart, Truck,
  PlusCircle, Pill, Settings, Building2, LogOut, User
} from 'lucide-react';

const Sidebar = () => {
  const navigate   = useNavigate();
  const branchName = sessionStorage.getItem('pharmacy_branch_name') || '';
  const branchId   = sessionStorage.getItem('pharmacy_branch')      || '';

  const branchEmoji = branchId === 'october' ? '🏥' : branchId === 'zayed' ? '🏨' : '💊';

  const handleSwitchBranch = () => {
    sessionStorage.removeItem('pharmacy_branch');
    sessionStorage.removeItem('pharmacy_branch_name');
    navigate('/login');
  };

  const navItems = [
    { path: '/dashboard',    icon: LayoutDashboard, label: 'Dashboard'    },
    { path: '/clinics',      icon: Building2,       label: 'Clinics'      },
    { path: '/doctor/approvals', icon: User,         label: 'Doctor Requests' },
    { path: '/orders',       icon: ShoppingCart,    label: 'Orders'       },
    { path: '/inventory',    icon: Package,         label: 'Inventory'    },
    { path: '/suppliers',    icon: Truck,           label: 'Suppliers'    },
    { path: '/inventory/add',icon: PlusCircle,      label: 'Add Medicine' },
  ];

  return (
    <aside className="fixed left-0 top-0 h-full w-56 z-50 bg-gradient-to-b from-blue-900 to-blue-800 border-r border-blue-700 shadow-xl flex flex-col">

      {/* Logo */}
      <div className="h-20 flex items-center px-4 border-b border-blue-700 flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-r from-blue-400 to-blue-500 flex items-center justify-center shadow-lg">
            <Pill className="w-6 h-6 text-white" />
          </div>
          <span className="font-bold text-lg text-white">PharmaCare</span>
        </div>
      </div>

      {/* Branch badge */}
      {branchName && (
        <div className="mx-3 mt-3 mb-1 px-3 py-2 bg-blue-700/50 border border-blue-600 rounded-xl flex items-center gap-2 flex-shrink-0">
          <span className="text-lg">{branchEmoji}</span>
          <div className="min-w-0">
            <p className="text-xs font-black text-white truncate">{branchName}</p>
            <p className="text-[10px] text-blue-300">Active Branch</p>
          </div>
        </div>
      )}

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-3 rounded-lg text-sm transition-all ${
                isActive
                  ? 'bg-blue-700 text-white shadow-lg'
                  : 'text-blue-200 hover:bg-blue-700/50 hover:text-white'
              }`
            }
          >
            <item.icon size={18} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom — settings + switch branch */}
      <div className="flex-shrink-0 px-3 pb-4 space-y-1 border-t border-blue-700 pt-3">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-3 rounded-lg text-sm transition-all ${
              isActive ? 'bg-blue-700 text-white' : 'text-blue-200 hover:bg-blue-700/50 hover:text-white'
            }`
          }
        >
          <Settings size={18} />
          <span>Settings</span>
        </NavLink>
        <button
          onClick={handleSwitchBranch}
          className="w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-red-300 hover:bg-red-900/30 hover:text-red-200 transition-all"
        >
          <LogOut size={18} />
          <span>Switch Branch</span>
        </button>
        <div className="text-xs text-blue-500 text-center pt-1">v1.0.0</div>
      </div>
    </aside>
  );
};

export default Sidebar;