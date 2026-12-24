import React from 'react';
import { AppProvider, useApp } from './core/appContext';
import { AppShell } from './components/AppShell';
import { LoginView } from './components/LoginView';
import { DashboardView } from './modules/dashboard/DashboardView';
import { CheckInView } from './modules/checkin/CheckInView';
import { EmployeesView } from './modules/employees/EmployeesView';
import { ShiftsView } from './modules/shifts/ShiftsView';
import { AssetsView } from './modules/assets/AssetsView';
import { VacationsView } from './modules/vacations/VacationsView';
import { AuditLogView } from './modules/audit/AuditLogView';
import { AdminView } from './modules/admin/AdminView';
import { SettingsView } from './modules/settings/SettingsView';

function ModuleRouter() {
  const { activeRoute, settings, isAuthenticated } = useApp();

  if (!isAuthenticated) {
    return <LoginView />;
  }

  const renderView = () => {
    switch (activeRoute) {
      case 'dashboard':
        return <DashboardView />;
      case 'checkin':
        return settings.enabledModules.checkin !== false ? <CheckInView /> : <DashboardView />;
      case 'employees':
        return settings.enabledModules.employees !== false ? <EmployeesView /> : <DashboardView />;
      case 'shifts':
        return settings.enabledModules.shifts !== false ? <ShiftsView /> : <DashboardView />;
      case 'assets':
        return settings.enabledModules.assets !== false ? <AssetsView /> : <DashboardView />;
      case 'vacations':
        return settings.enabledModules.vacations !== false ? <VacationsView /> : <DashboardView />;
      case 'audit':
        return settings.enabledModules.audit !== false ? <AuditLogView /> : <DashboardView />;
      case 'admin':
        return settings.enabledModules.admin !== false ? <AdminView /> : <DashboardView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return <AppShell>{renderView()}</AppShell>;
}

export default function App() {
  return (
    <AppProvider>
      <ModuleRouter />
    </AppProvider>
  );
}
