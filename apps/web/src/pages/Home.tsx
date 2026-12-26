import { Link } from 'react-router';
import { useAnalytics } from '../analytics';

export function Home() {
  const analytics = useAnalytics();
  return (
    <>
      <h1>A short list for today.</h1>
      <p>Three open tasks for free. As many as you like on Pro.</p>
      <Link
        className="primary"
        to="/signup"
        onClick={() => analytics.send((events) => events.signupStarted({ placement: 'hero' }))}
      >
        Get started
      </Link>
    </>
  );
}
