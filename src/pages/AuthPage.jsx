import { useState } from "react";
import { ArrowRight, CircleDollarSign, LockKeyhole, Mail, UserRound } from "lucide-react";
import { login, register } from "../api/client.js";

export default function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ fullName: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      if (mode === "register") await register(form.fullName.trim(), form.email.trim(), form.password);
      const session = await login(form.email.trim(), form.password);
      if (!session.access_token) throw new Error("The API did not return an access token.");
      setForm({ fullName: "", email: "", password: "" });
      onAuthenticated(session.access_token);
    } catch (requestError) {
      setError(requestError.message || "Sign-in failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  return (
    <main className="auth-page">
      <section className="auth-aside" aria-label="About Ledgerly">
        <div className="brand auth-brand" aria-label="Ledgerly">
          <span className="brand-mark"><CircleDollarSign size={23} strokeWidth={2.2} /></span>
          <span>ledgerly<span className="brand-dot">.</span></span>
        </div>
        <div className="auth-pitch">
          <span className="eyebrow">MONEY, IN GOOD ORDER</span>
          <h1>A calmer way to understand your money.</h1>
          <p>Bring your accounts into focus and make everyday spending easier to follow.</p>
        </div>
        <div className="auth-decoration" aria-hidden="true">
          <div className="decor-line decor-line-one" />
          <div className="decor-line decor-line-two" />
          <div className="decor-glow" />
          <div className="decor-label"><span /> Your finances, at a glance</div>
        </div>
        <p className="auth-footer">Private by design. Built for your everyday.</p>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="mobile-brand brand">
            <span className="brand-mark"><CircleDollarSign size={23} strokeWidth={2.2} /></span>
            <span>ledgerly<span className="brand-dot">.</span></span>
          </div>
          <div className="auth-heading">
            <span className="eyebrow">{mode === "login" ? "WELCOME BACK" : "GET STARTED"}</span>
            <h2>{mode === "login" ? "Sign in to Ledgerly" : "Create your account"}</h2>
            <p>{mode === "login" ? "Your financial overview is waiting." : "A clearer picture starts here."}</p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === "register" && (
              <label className="field">
                <span>Full name</span>
                <span className="input-wrap">
                  <UserRound size={17} aria-hidden="true" />
                  <input autoComplete="name" name="fullName" onChange={(event) => setForm({ ...form, fullName: event.target.value })} placeholder="Your name" required value={form.fullName} />
                </span>
              </label>
            )}
            <label className="field">
              <span>Email address</span>
              <span className="input-wrap">
                <Mail size={17} aria-hidden="true" />
                <input autoComplete="email" name="email" onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@example.com" required type="email" value={form.email} />
              </span>
            </label>
            <label className="field">
              <span>Password</span>
              <span className="input-wrap">
                <LockKeyhole size={17} aria-hidden="true" />
                <input autoComplete={mode === "login" ? "current-password" : "new-password"} name="password" onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Enter your password" required type="password" value={form.password} />
              </span>
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary auth-submit" disabled={isSubmitting} type="submit">
              {isSubmitting ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
              {!isSubmitting && <ArrowRight size={17} />}
            </button>
          </form>

          <p className="auth-switch">
            {mode === "login" ? "New to Ledgerly?" : "Already have an account?"}
            <button onClick={() => changeMode(mode === "login" ? "register" : "login")} type="button">
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <p className="auth-security"><LockKeyhole size={13} /> Your session stays in this browser tab.</p>
        </div>
      </section>
    </main>
  );
}
