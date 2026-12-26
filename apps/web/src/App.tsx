import { useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router';
import { PageViews, useAnalytics } from './analytics';
import { api, type User } from './api';
import { Home } from './pages/Home';
import { SignUp } from './pages/SignUp';
import { Tasks } from './pages/Tasks';
import { UpgradeButton } from './UpgradeButton';

export function App({ initialUser }: { initialUser: User | undefined }) {
  const [user, setUser] = useState(initialUser);
  const analytics = useAnalytics();
  const navigate = useNavigate();

  function signedIn(next: User) {
    analytics.setUser(next.id);
    setUser(next);
    void navigate('/tasks');
  }

  async function logOut() {
    await api.logOut();
    analytics.reset();
    setUser(undefined);
    void navigate('/');
  }

  return (
    <>
      <PageViews />
      <header>
        <Link to="/">Tasklight</Link>
        {user ? (
          <nav>
            {user.plan === 'free' && <UpgradeButton placement="header" onUpgraded={setUser} />}
            <button onClick={() => void logOut()}>Log out</button>
          </nav>
        ) : (
          <Link
            to="/signup"
            onClick={() => analytics.send((events) => events.signupStarted({ placement: 'header' }))}
          >
            Sign up
          </Link>
        )}
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/signup" element={<SignUp onSignedIn={signedIn} />} />
          <Route
            path="/tasks"
            element={user ? <Tasks user={user} onUpgraded={setUser} /> : <Navigate to="/signup" replace />}
          />
          <Route path="*" element={<p>There is nothing here.</p>} />
        </Routes>
      </main>
    </>
  );
}
