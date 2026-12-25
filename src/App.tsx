import { App as AntdApp, ConfigProvider } from 'antd';
import { jobPulseTheme } from './theme';
import { AppStoreProvider, useAppStore } from './store/useAppStore';
import { LoginView } from './components/LoginView';
import { UserPortal } from './components/UserPortal';
import { AgentPortal } from './components/AgentPortal';

function PortalRouter() {
  const { role } = useAppStore();

  if (role === 'user') {
    return <UserPortal />;
  }
  if (role === 'agent') {
    return <AgentPortal />;
  }
  return <LoginView />;
}

export default function App() {
  return (
    <ConfigProvider theme={jobPulseTheme}>
      <AntdApp>
        <AppStoreProvider>
          <PortalRouter />
        </AppStoreProvider>
      </AntdApp>
    </ConfigProvider>
  );
}
