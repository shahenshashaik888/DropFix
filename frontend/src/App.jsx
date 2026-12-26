import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DashboardLayout } from './layouts/DashboardLayout';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ProfilePage } from './pages/ProfilePage';
import { DashboardPage } from './pages/DashboardPage';
import { NdrListPage } from './pages/NdrListPage';
import { ShipmentDetailPage } from './pages/ShipmentDetailPage';
import { OpsConsolePage } from './pages/OpsConsolePage';
import { CustomerChatPage } from './pages/CustomerChatPage';
import { TmsIntegrationPage } from './pages/TmsIntegrationPage';
import { BrandsPage } from './pages/BrandsPage';
import { ReportsPage } from './pages/ReportsPage';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1220] text-sm text-[#94A3B8]">
        Loading Dellivery NDR Rescue...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          {/* Standalone WhatsApp-style customer chat page */}
          <Route path="/chat" element={<CustomerChatPage />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="ndr" element={<NdrListPage />} />
            <Route path="ndr/:awb" element={<ShipmentDetailPage />} />
            <Route path="ops" element={<OpsConsolePage />} />
            <Route path="tms" element={<TmsIntegrationPage />} />
            <Route path="brands" element={<BrandsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
