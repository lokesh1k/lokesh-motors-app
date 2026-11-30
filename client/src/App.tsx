import React, { useCallback, useEffect, useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { Layout } from './components/Layout';
import type { AppSection } from './components/GlobalSearch';
import type { ServiceJob } from './types';
import { SetupPage } from './pages/SetupPage';
import { LoginPage } from './pages/LoginPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { ServicesPage } from './pages/ServicesPage';
import { BillingPage } from './pages/BillingPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { StaffPage } from './pages/StaffPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRouter() {
  const { user, needsSetup, loading, hasPermission } = useAuth();
  const [authView, setAuthView] = useState<'login' | 'forgot'>('login');
  const [section, setSection] = useState<AppSection>('dashboard');
  const [focusId, setFocusId] = useState<string | undefined>(undefined);
  const [prefillServiceIntake, setPrefillServiceIntake] = useState<{
    customerId: string;
    vehicleId?: string;
  } | null>(null);
  const [prefillInvoiceService, setPrefillInvoiceService] = useState<ServiceJob | null>(null);

  const canAccessSection = useCallback(
    (s: AppSection): boolean => {
      if (!user) return false;
      if (user.role === 'ADMIN') return true;
      switch (s) {
        case 'dashboard':
          return hasPermission('viewDashboard');
        case 'customers':
          return (
            hasPermission('manageCustomers') ||
            hasPermission('createServices') ||
            hasPermission('manageBilling')
          );
        case 'vehicles':
          return (
            hasPermission('manageVehicles') ||
            hasPermission('manageCustomers') ||
            hasPermission('createServices')
          );
        case 'services':
          return hasPermission('createServices') || hasPermission('updateServiceStatus');
        case 'billing':
          return hasPermission('manageBilling') || hasPermission('managePayments');
        case 'payments':
          return hasPermission('managePayments') || hasPermission('manageBilling');
        case 'reports':
          return hasPermission('viewReports');
        case 'staff':
        case 'settings':
          return false;
      }
    },
    [user, hasPermission],
  );

  // Redirect to first permitted section if permissions change in real time
  useEffect(() => {
    if (!user) return;
    if (!canAccessSection(section)) {
      const order: AppSection[] = [
        'dashboard',
        'services',
        'customers',
        'vehicles',
        'billing',
        'payments',
        'reports',
      ];
      const fallback = order.find((s) => canAccessSection(s));
      if (fallback) setSection(fallback);
    }
  }, [user, section, canAccessSection]);

  const handleNavigate = (target: AppSection, id?: string) => {
    if (!canAccessSection(target)) return;
    setFocusId(id);
    setSection(target);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        Connecting to Lokesh Motors...
      </div>
    );
  }

  if (needsSetup) {
    return <SetupPage />;
  }

  if (!user) {
    if (authView === 'forgot') {
      return <ForgotPasswordPage onBackToLogin={() => setAuthView('login')} />;
    }
    return <LoginPage onForgotPassword={() => setAuthView('forgot')} />;
  }

  return (
    <Layout activeSection={section} onNavigate={handleNavigate}>
      {section === 'dashboard' && canAccessSection('dashboard') ? (
        <DashboardPage onNavigate={handleNavigate} />
      ) : null}

      {section === 'customers' && canAccessSection('customers') ? (
        <CustomersPage
          focusId={focusId}
          onClearFocus={() => setFocusId(undefined)}
          onNavigate={handleNavigate}
          onStartService={(customerId, vehicleId) => {
            setPrefillServiceIntake({ customerId, vehicleId });
            handleNavigate('services');
          }}
        />
      ) : null}

      {section === 'vehicles' && canAccessSection('vehicles') ? (
        <VehiclesPage
          focusId={focusId}
          onClearFocus={() => setFocusId(undefined)}
          onNavigate={handleNavigate}
          onStartService={(customerId, vehicleId) => {
            setPrefillServiceIntake({ customerId, vehicleId });
            handleNavigate('services');
          }}
        />
      ) : null}

      {section === 'services' && canAccessSection('services') ? (
        <ServicesPage
          focusId={focusId}
          onClearFocus={() => setFocusId(undefined)}
          prefillIntake={prefillServiceIntake}
          onClearPrefill={() => setPrefillServiceIntake(null)}
          onNavigate={handleNavigate}
          onGenerateInvoice={(svc) => {
            setPrefillInvoiceService(svc);
            handleNavigate('billing');
          }}
        />
      ) : null}

      {section === 'billing' && canAccessSection('billing') ? (
        <BillingPage
          focusId={focusId}
          onClearFocus={() => setFocusId(undefined)}
          prefillService={prefillInvoiceService}
          onClearPrefill={() => setPrefillInvoiceService(null)}
          onNavigate={handleNavigate}
        />
      ) : null}

      {section === 'payments' && canAccessSection('payments') ? (
        <PaymentsPage
          focusInvoiceId={focusId}
          onClearFocus={() => setFocusId(undefined)}
          onNavigate={handleNavigate}
        />
      ) : null}

      {section === 'staff' && canAccessSection('staff') ? <StaffPage /> : null}

      {section === 'reports' && canAccessSection('reports') ? <ReportsPage /> : null}

      {section === 'settings' && canAccessSection('settings') ? (
        <SettingsPage onNavigate={handleNavigate} />
      ) : null}
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <RealtimeProvider>
            <AppRouter />
          </RealtimeProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
