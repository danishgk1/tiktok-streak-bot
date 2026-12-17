import React, { useEffect, useRef, useState } from 'react';
import { Layout } from './components/Layout';
import { apiFetch } from './lib/api';
import { DashboardPage } from './pages/DashboardPage';
import { FriendsPage } from './pages/FriendsPage';
import { LoginPage } from './pages/LoginPage';
import { LogsPage } from './pages/LogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TestSendPage } from './pages/TestSendPage';
import { VideosPage } from './pages/VideosPage';
import type { Friend, PageKey, QueueState, StepLog } from './types';

export const App: React.FC = () => {
  const [authChecked, setAuthChecked] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageKey>('dashboard');

  const [liveQueue, setLiveQueue] = useState<QueueState | null>(null);
  const [preselectedFriend, setPreselectedFriend] = useState<Friend | null>(null);
  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const [liveTestSteps, setLiveTestSteps] = useState<StepLog[]>([]);
  const activeTestIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeTestIdRef.current = activeTestId;
  }, [activeTestId]);

  useEffect(() => {
    void (async () => {
      try {
        const me = await apiFetch<{ authenticated: boolean; username: string }>('/api/auth/me');
        if (me.authenticated) setUsername(me.username);
      } catch {
        setUsername(null);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  // Hubungkan SSE stream setelah login
  useEffect(() => {
    if (!username) return;
    const es = new EventSource('/api/events/stream', { withCredentials: true });

    const handleQueue = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (parsed?.data) setLiveQueue(parsed.data as QueueState);
      } catch {
        // ignore parse errors
      }
    };

    const handleBatchFinished = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (parsed?.data?.queue) setLiveQueue(parsed.data.queue as QueueState);
      } catch {
        // ignore
      }
    };

    const handleTestStep = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data);
        const stepData = parsed?.data as { testId?: string; step: string; message: string; timestamp: string };
        if (stepData && (!activeTestIdRef.current || stepData.testId === activeTestIdRef.current)) {
          setLiveTestSteps((prev) => [
            ...prev,
            { step: stepData.step, message: stepData.message, timestamp: stepData.timestamp },
          ]);
        }
      } catch {
        // ignore
      }
    };

    es.addEventListener('queue_status', handleQueue);
    es.addEventListener('batch_started', handleQueue);
    es.addEventListener('batch_progress', handleQueue);
    es.addEventListener('batch_finished', handleBatchFinished);
    es.addEventListener('test_send_step', handleTestStep);

    return () => {
      es.close();
    };
  }, [username]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUsername(null);
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-950 text-sm text-zinc-400">
        Memeriksa sesi admin...
      </div>
    );
  }

  if (!username) {
    return <LoginPage onSuccess={(u) => setUsername(u)} />;
  }

  return (
    <Layout activePage={activePage} onNavigate={setActivePage} username={username} onLogout={handleLogout}>
      {activePage === 'dashboard' && <DashboardPage onNavigate={setActivePage} liveQueue={liveQueue} />}
      {activePage === 'friends' && (
        <FriendsPage
          onQuickTestSend={(friend) => {
            setPreselectedFriend(friend);
            setActivePage('test-send');
          }}
        />
      )}
      {activePage === 'videos' && <VideosPage />}
      {activePage === 'test-send' && (
        <TestSendPage
          preselectedFriend={preselectedFriend}
          liveSteps={liveTestSteps}
          activeTestId={activeTestId}
          onStartTestId={(id) => {
            setActiveTestId(id);
            setLiveTestSteps([]);
          }}
        />
      )}
      {activePage === 'logs' && <LogsPage />}
      {activePage === 'settings' && <SettingsPage />}
    </Layout>
  );
};
