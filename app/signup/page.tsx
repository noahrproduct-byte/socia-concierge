"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, Lock, Eye, EyeOff, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import BrandMark from "@/components/BrandMark";
import ClientProof from "@/components/ClientProof";
import AuthShell, { GoogleIcon } from "@/components/AuthShell";
import ConfirmCode from "@/components/ConfirmCode";
import { RESEND_WAIT, alreadyRegistered, sendProblem } from "@/lib/authEmail";
import { claimOfferAtSignUp } from "@/components/pricing/claimAtSignUp";
import { useLaunch } from "@/components/pricing/visitOfferClock";

export default function SignupPage() {
  const router = useRouter();
  const supabase = createClient();
  // Which offer runs, from the server (layout.tsx), for claimOfferAtSignUp below: a wrong device date can't stop it.
  useLaunch();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // The address a confirmation code was sent to: the form gives way to "check your email".
  const [sentTo, setSentTo] = useState<string | null>(null);

  // Already signed in? Straight to the app instead of a signup form.
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) router.replace("/dashboard");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setErr("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setErr(null);
    setMsg(null);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setLoading(false);
    if (error) {
      setErr(sendProblem(error) ?? error.message);
      return;
    }
    // The first-visit offer is recorded with the account, before the email is confirmed in whatever browser that happens.
    if (data.user && !alreadyRegistered(data.user)) claimOfferAtSignUp(data.user.id);
    if (data.session) {
      router.push("/onboarding");
      router.refresh();
    } else if (alreadyRegistered(data.user)) {
      // Nothing was sent: this address already has an account.
      setErr("That email already has a SOCIA account. Log in instead, or reset your password from the log-in page.");
    } else {
      setSentTo(email);
    }
  }

  async function signUpWithGoogle() {
    setErr(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setErr(error.message);
  }

  if (sentTo) {
    return (
      <AuthShell>
        <div className="auth-mobilelogo">
          <BrandMark size={32} />SOCIA
        </div>
        <ConfirmCode
          email={sentTo}
          after="/onboarding"
          emailRedirectTo={`${window.location.origin}/auth/callback`}
          startWait={RESEND_WAIT}
          intro="Enter the code to confirm your address and finish signing up."
          onOtherEmail={() => setSentTo(null)}
        />
        <div className="authfoot">
          <span>
            Already confirmed?<Link href="/login">Log in</Link>
          </span>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="auth-mobilelogo">
        <BrandMark size={32} />SOCIA
      </div>

      <ClientProof show="views" />
      <h1>Create your account</h1>
      <p className="auth-sub">Start planning smarter content in minutes.</p>

      <button className="gbtn" onClick={signUpWithGoogle} type="button">
        <GoogleIcon />
        Continue with Google
      </button>

      <div className="divider">
        <span>or sign up with email</span>
      </div>

      <form onSubmit={signUp}>
        <label htmlFor="signup-email">Email</label>
        <div className="field">
          <Mail size={18} className="field-ico" aria-hidden />
          <input
            id="signup-email"
            autoComplete="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <label htmlFor="signup-password">Password</label>
        <div className="field">
          <Lock size={18} className="field-ico" aria-hidden />
          <input
            id="signup-password"
            autoComplete="new-password"
            type={showPw ? "text" : "password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
          <button
            type="button"
            className="field-eye"
            onClick={() => setShowPw((s) => !s)}
            aria-label={showPw ? "Hide password" : "Show password"}
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <button className="authbtn" type="submit" disabled={loading}>
          {loading ? "Creating account…" : <>Create account <ArrowRight size={18} aria-hidden /></>}
        </button>
      </form>

      {msg && <div className="authmsg ok">{msg}</div>}
      {err && <div className="authmsg err">{err}</div>}

      <div className="authfoot">
        <span>
          Already have an account?<Link href="/login">Log in</Link>
        </span>
        <span className="tos">
          By signing up you agree to our <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.
        </span>
      </div>
    </AuthShell>
  );
}
