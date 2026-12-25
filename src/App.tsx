import { App as AntdApp, ConfigProvider } from 'antd';
import { jobPulseTheme } from './theme';
import { AppStoreProvider, useAppStore } from './store/useAppStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { UserPortal } from './components/UserPortal';
import { AgentPortal } from './components/AgentPortal';

function PortalRouter() {
  const { authReady, user, role } = useAppStore();

  if (!authReady || !user || !user.emailVerified || !role) {
    return <LoginView />;
  }
  if (role === 'user') {
    return <UserPortal />;
  }
  return <AgentPortal />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConfigProvider theme={jobPulseTheme}>
        <AntdApp>
          <AppStoreProvider>
            <PortalRouter />
          </AppStoreProvider>
        </AntdApp>
      </ConfigProvider>
    </ErrorBoundary>
  );
}
