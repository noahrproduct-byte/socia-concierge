"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import SignupShell from "@/components/signup/SignupShell";

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = createClient();
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function updatePassword(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setErr("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setErr(null);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      setErr(error.message);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <SignupShell steps={false}>
      <h2>Set a new password</h2>
      <p className="auth-sub">Choose a new password for your account.</p>

      <form onSubmit={updatePassword}>
        <label htmlFor="reset-password">New password</label>
        <div className="field">
          <Lock size={18} className="field-ico" aria-hidden />
          <input
            id="reset-password"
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
          {loading ? "Updating…" : "Update password"}
        </button>
      </form>

      {err && <div className="authmsg err" role="alert">{err}</div>}
    </SignupShell>
  );
}
