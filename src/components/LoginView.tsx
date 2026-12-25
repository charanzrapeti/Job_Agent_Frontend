import { useState } from 'react';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { ArrowRight, Bot, Briefcase, Lock, User } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const { Title, Paragraph, Text } = Typography;

export function LoginView() {
  const { loginAsUser, loginAsAgent, jobs } = useAppStore();
  const [error, setError] = useState<string | null>(null);
  const [form] = Form.useForm<{ username: string; password: string }>();

  const filteredCount = jobs.filter((j) => j.stage === 'filtered').length;
  const pendingCount = jobs.filter((j) => j.stage === 'queued' && j.queueStatus !== 'done').length;

  const handleUserSubmit = (values: { username: string; password: string }) => {
    const ok = loginAsUser(values.username, values.password);
    if (!ok) {
      setError('Invalid credentials. Use username "user" and password "user".');
      return;
    }
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white px-6 h-[60px] flex items-center justify-between">
        <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          JobPulse
        </span>
        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
          Web &amp; Mobile Workspace Preview
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
        <div className="w-full max-w-[980px]">
          <div className="mb-10 max-w-2xl">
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
              Sign in to your job review workspace
            </Title>
            <Paragraph style={{ fontSize: 15, color: '#475569', marginBottom: 0, lineHeight: 1.6 }}>
              Choose the User portal to review filtered roles, leave notes, and track updates, or
              enter the Agent portal to create jobs and process approved actions.
            </Paragraph>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            {/* Login as User (with username & password) */}
            <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 text-slate-900 mb-2">
                  <Briefcase className="h-5 w-5 text-indigo-600 shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-lg font-semibold m-0">Login as User</h2>
                </div>
                <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                  Read AI-prepared jobs, inspect Overleaf documents, submit human feedback, and
                  approve roles into the queue.
                </p>

                {error && (
                  <Alert
                    type="error"
                    showIcon
                    title={error}
                    className="mb-5"
                  />
                )}

                <Form
                  form={form}
                  layout="vertical"
                  onFinish={handleUserSubmit}
                  onValuesChange={() => {
                    if (error) setError(null);
                  }}
                  requiredMark={false}
                >
                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Username</span>}
                    name="username"
                    rules={[{ required: true, message: 'Enter your username' }]}
                    className="mb-4"
                  >
                    <Input
                      prefix={<User className="h-4 w-4 text-slate-400 mr-1" aria-hidden="true" />}
                      placeholder="user"
                      autoComplete="username"
                      size="large"
                    />
                  </Form.Item>

                  <Form.Item
                    label={<span className="text-sm font-medium text-slate-700">Password</span>}
                    name="password"
                    rules={[{ required: true, message: 'Enter your password' }]}
                    className="mb-5"
                  >
                    <Input.Password
                      prefix={<Lock className="h-4 w-4 text-slate-400 mr-1" aria-hidden="true" />}
                      placeholder="user"
                      autoComplete="current-password"
                      size="large"
                    />
                  </Form.Item>

                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    block
                    className="h-11"
                  >
                    Sign in as User
                  </Button>
                </Form>
              </div>

              <div className="pt-5 mt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Demo credentials:{' '}
                  <Text code className="font-mono-num text-xs">
                    user
                  </Text>{' '}
                  /{' '}
                  <Text code className="font-mono-num text-xs">
                    user
                  </Text>
                </span>
                <span className="font-mono-num whitespace-nowrap">
                  {filteredCount} filtered
                </span>
              </div>
            </section>

            {/* Login as Agent (instant one-click button, NO login form) */}
            <section className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 text-slate-900 mb-2">
                  <Bot className="h-5 w-5 text-indigo-600 shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-lg font-semibold m-0">Login as Agent</h2>
                </div>
                <p className="text-sm text-slate-600 mb-8 leading-relaxed">
                  Open the agent control workspace directly to upload new filtered jobs with
                  Overleaf links and process human-approved pending actions.
                </p>

                <div className="border-t border-b border-slate-100 divide-y divide-slate-100 mb-8">
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <span className="text-sm text-slate-700 font-medium">Assigned Jobs</span>
                    <span className="text-xs text-slate-500">Create jobs, AI edits &amp; Overleaf URLs</span>
                  </div>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <span className="text-sm text-slate-700 font-medium">Pending Actions</span>
                    <span className="text-xs text-slate-500">Review human inputs &amp; run applications</span>
                  </div>
                  <div className="py-3.5 flex items-center justify-between gap-4">
                    <span className="text-sm text-slate-700 font-medium">Update Dispatch</span>
                    <span className="text-xs text-slate-500">Send interview or status alerts to User</span>
                  </div>
                </div>
              </div>

              <div>
                <Button
                  type="default"
                  size="large"
                  block
                  onClick={loginAsAgent}
                  className="h-11 border-indigo-200 text-indigo-700 hover:!border-indigo-500 hover:!text-indigo-800 hover:!bg-indigo-50/50"
                >
                  <span className="inline-flex items-center justify-center gap-2">
                    <span>Login as Agent</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </span>
                </Button>

                <div className="pt-5 mt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Direct access · No password required</span>
                  <span className="font-mono-num whitespace-nowrap">
                    {pendingCount} active in queue
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
