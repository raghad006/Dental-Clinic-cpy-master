import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { InventoryProvider }  from './contexts/InventoryContext';
import { OrdersProvider }     from './contexts/OrdersContext';
import { SuppliersProvider }  from './contexts/SuppliersContext';
import { ClinicsProvider }    from './contexts/ClinicsContext';
import Header           from './components/Header';
import Sidebar          from './components/Sidebar';
import Dashboard        from './pages/Dashboard';
import Inventory        from './pages/Inventory';
import Orders           from './pages/Orders';
import AddMedicine      from './pages/AddMedicine';
import OrderDetails     from './pages/OrderDetails';
import CreateOrder      from './pages/CreateOrder';
import ConnectClinic    from './pages/ConnectClinic';
import ConnectSupplier  from './pages/ConnectSupplier';
import Suppliers        from './pages/Suppliers';
import ConnectedClinics from './pages/ConnectedClinics';
import PharmacyLogin    from './pages/PharmacyLogin';

// Guard: redirect to /login if no branch is selected
function BranchRoute({ children }) {
  const branch = sessionStorage.getItem('pharmacy_branch');
  if (!branch) return <Navigate to="/login" replace />;
  return children;
}

// All Firebase-backed providers are mounted ONLY inside BranchRoute,
// so they never try to fetch Firestore before the user has logged in.
function AppShell() {
  return (
    <InventoryProvider>
      <OrdersProvider>
        <SuppliersProvider>
          <ClinicsProvider>
            <div className="min-h-screen bg-blue-50">
              <Sidebar />
              <Header />
              <main className="pt-20 pl-56 min-h-screen bg-blue-50">
                <div className="p-8">
                  <Routes>
                    <Route path="/"                  element={<Navigate to="/orders" replace />} />
                    <Route path="/dashboard"         element={<Dashboard />} />
                    <Route path="/clinics"           element={<ConnectedClinics />} />
                    <Route path="/clinics/connect"   element={<ConnectClinic />} />
                    <Route path="/inventory"         element={<Inventory />} />
                    <Route path="/inventory/add"     element={<AddMedicine />} />
                    <Route path="/orders"            element={<Orders />} />
                    <Route path="/orders/new"        element={<CreateOrder />} />
                    <Route path="/orders/:id"        element={<OrderDetails />} />
                    <Route path="/suppliers"         element={<Suppliers />} />
                    <Route path="/suppliers/connect" element={<ConnectSupplier />} />
                    <Route path="/pharmacist"        element={<Navigate to="/orders" replace />} />
                  </Routes>
                </div>
              </main>
            </div>
          </ClinicsProvider>
        </SuppliersProvider>
      </OrdersProvider>
    </InventoryProvider>
  );
}

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<PharmacyLogin />} />
        <Route path="/*" element={
          <BranchRoute>
            <AppShell />
          </BranchRoute>
        } />
      </Routes>
    </Router>
  );
}

export default App;
