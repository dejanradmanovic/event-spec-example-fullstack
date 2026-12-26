import { useState } from 'react';
import { api, type User } from '../api';

export function SignUp({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [error, setError] = useState<string>();

  async function submit(form: FormData) {
    const submitAs = form.get('action') === 'login' ? api.logIn : api.signUp;
    try {
      onSignedIn(await submitAs(String(form.get('email')), String(form.get('password'))));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const { submitter } = event.nativeEvent as SubmitEvent;
        void submit(new FormData(event.currentTarget, submitter));
      }}
    >
      <h1>Create your account</h1>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input name="password" type="password" minLength={8} required />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" name="action" value="signup">
        Create account
      </button>
      <button name="action" value="login">
        I have an account
      </button>
    </form>
  );
}
