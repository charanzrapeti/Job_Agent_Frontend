import { useState } from 'react';
import { Alert, Button, Spin, Typography } from 'antd';
import { ArrowRight, Bot, Briefcase, LogOut } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const { Title, Paragraph } = Typography;

export function LoginView() {
  const {
    authReady,
    user,
    authError,
    signInWithGoogle,
    signOutAccount,
    enterUserPortal,
    enterAgentPortal,
    jobs,
  } = useAppStore();
  const [signingIn, setSigningIn] = useState(false);

  const filteredCount = jobs.filter((j) => j.stage === 'filtered').length;
  const pendingCount = jobs.filter((j) => j.stage === 'queued' && j.queueStatus !== 'done').length;

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Spin size="large" description="Connecting to Firebase..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white px-6 h-[60px] flex items-center justify-between gap-4">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          JobPulse
        </span>
        {user ? (
          <Button
            type="text"
            icon={<LogOut className="h-4 w-4 text-slate-500" aria-hidden="true" />}
            onClick={() => void signOutAccount()}
            className="h-9 px-3 text-slate-600 hover:!text-slate-900 whitespace-nowrap shrink-0"
          >
            Sign Out
          </Button>
        ) : (
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            Synced via Google Account
          </span>
        )}
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
        {!user ? (
          <div className="w-full max-w-[460px] bg-white border border-slate-200 rounded-xl p-8 sm:p-9">
            <Title
              level={1}
              style={{
                fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
                fontSize: 'clamp(1.65rem, 2.8vw, 2rem)',
                fontWeight: 600,
                lineHeight: 1.2,
                letterSpacing: '-0.025em',
                color: '#0F172A',
                marginBottom: 10,
              }}
            >
              Sign in to JobPulse
            </Title>
            <Paragraph style={{ fontSize: 15, color: '#475569', marginBottom: 28, lineHeight: 1.6 }}>
              Sign in once with your Google account to access both your User and Agent portals,
              linked and synced in real time through Cloud Firestore.
            </Paragraph>

            {authError && (
              <Alert type="error" showIcon title={authError} className="mb-5" />
            )}

            <Button
              type="primary"
              size="large"
              block
              loading={signingIn}
              onClick={() => void handleGoogleSignIn()}
              className="h-11"
            >
              <span className="inline-flex items-center justify-center gap-2">
                <span>Continue with Google</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </span>
            </Button>
          </div>
        ) : !user.emailVerified ? (
          <div className="w-full max-w-[520px] bg-white border border-slate-200 rounded-xl p-8">
            <Alert
              type="warning"
              showIcon
              title="Email verification required"
              description="Please use a verified Google account to access your Firestore workspace."
              className="mb-5"
            />
            <Button onClick={() => void signOutAccount()} block>
              Sign in with a different account
            </Button>
          </div>
        ) : (
          <div className="w-full max-w-[980px]">
            <div className="mb-10 max-w-2xl">
              <div className="text-xs text-slate-500 mb-2">
                Signed in as {user.displayName || user.email}
              </div>
              <Title
                level={1}
                style={{
                  fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
                  fontSize: 'clamp(1.85rem, 3.2vw, 2.5rem)',
                  fontWeight: 600,
                  lineHeight: 1.15,
                  letterSpacing: '-0.025em',
                  color: '#0F172A',
                  marginBottom: 12,
                }}
              >
                Choose your portal
              </Title>
              <Paragraph style={{ fontSize: 15, color: '#475569', marginBottom: 0, lineHeight: 1.6 }}>
                Both portals share your signed-in Google account so every job, human note, document
                link, and status update stays connected in real time across web and Android.
              </Paragraph>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-slate-900 mb-2">
                    <Briefcase className="h-5 w-5 text-indigo-600 shrink-0" aria-hidden="true" />
                    <h2 className="font-display text-lg font-semibold m-0">Login as User</h2>
                  </div>
                  <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                    Review filtered roles, read Overleaf CV and motivation letter changes, submit
                    human feedback, approve or reject jobs, and track email updates.
                  </p>
                </div>

                <div>
                  <Button
                    type="primary"
                    size="large"
                    block
                    onClick={enterUserPortal}
                    className="h-11"
                  >
                    <span className="inline-flex items-center justify-center gap-2">
                      <span>Login as User</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </span>
                  </Button>
                  <div className="pt-5 mt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>Linked to this account</span>
                    <span className="font-mono-num whitespace-nowrap">
                      {filteredCount} filtered
                    </span>
                  </div>
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-slate-900 mb-2">
                    <Bot className="h-5 w-5 text-indigo-600 shrink-0" aria-hidden="true" />
                    <h2 className="font-display text-lg font-semibold m-0">Login as Agent</h2>
                  </div>
                  <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                    Create assigned jobs with AI edits and Overleaf document links, and process
                    approved jobs arriving in Pending Actions from the User portal.
                  </p>
                </div>

                <div>
                  <Button
                    type="default"
                    size="large"
                    block
                    onClick={enterAgentPortal}
                    className="h-11 border-indigo-200 text-indigo-700 hover:!border-indigo-500 hover:!text-indigo-800 hover:!bg-indigo-50/50"
                  >
                    <span className="inline-flex items-center justify-center gap-2">
                      <span>Login as Agent</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </span>
                  </Button>
                  <div className="pt-5 mt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>Linked to this account</span>
                    <span className="font-mono-num whitespace-nowrap">
                      {pendingCount} active in queue
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
