import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { Link, useSearchParams } from "react-router-dom";
import { authApi } from "../api/api";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import SiteFooter from "../components/layout/SiteFooter";

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!token) return setError("This reset link is missing its token.");
    if (password !== confirmation) return setError("Passwords do not match.");
    setIsSubmitting(true);
    try {
      const response = await authApi.confirmPasswordReset({ token, password });
      setMessage(response.data.message);
    } catch (requestError: unknown) {
      setError(axios.isAxiosError(requestError) ? requestError.response?.data?.message || "This reset link is invalid or expired." : "This reset link is invalid or expired.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-app px-4 py-6 md:px-6">
      <main className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-md flex-col justify-center">
        <Card className="p-5 sm:p-8">
          <p className="field-label">Account access</p>
          <h1 className="mt-3 text-4xl font-bold text-app-text">Set a new password</h1>
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <label className="block text-sm font-semibold text-app-text">New password<Input className="mt-2" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required autoComplete="new-password" /></label>
            <label className="block text-sm font-semibold text-app-text">Confirm new password<Input className="mt-2" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} minLength={8} required autoComplete="new-password" /></label>
            {message ? <p className="rounded-2xl border border-app-success/30 bg-app-success/10 p-3 text-sm text-app-text">{message}</p> : null}
            {error ? <p className="rounded-2xl border border-app-danger/30 bg-app-danger/10 p-3 text-sm text-app-danger">{error}</p> : null}
            <Button type="submit" className="w-full" disabled={isSubmitting || Boolean(message)}>{isSubmitting ? "Saving..." : "Reset password"}</Button>
          </form>
          <Link to="/login" className="mt-5 block text-center text-sm font-semibold text-app-primary hover:underline">Back to login</Link>
        </Card>
        <SiteFooter />
      </main>
    </div>
  );
}
