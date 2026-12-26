import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { authApi } from "../api/api";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import SiteFooter from "../components/layout/SiteFooter";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setIsSubmitting(true);
    try {
      const response = await authApi.requestPasswordReset(email);
      setMessage(response.data.message);
    } catch (requestError: unknown) {
      setError(axios.isAxiosError(requestError) ? requestError.response?.data?.message || "We could not start the reset. Please try again." : "We could not start the reset. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-app px-4 py-6 md:px-6">
      <main className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-md flex-col justify-center">
        <Card className="p-5 sm:p-8">
          <p className="field-label">Account access</p>
          <h1 className="mt-3 text-4xl font-bold text-app-text">Forgot your password?</h1>
          <p className="mt-4 text-sm leading-7 text-app-text-soft">Enter your account email. If it exists, Athlytic will send a reset link that expires in 30 minutes.</p>
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <label className="block text-sm font-semibold text-app-text">Account email<Input className="mt-2" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
            {message ? <p className="rounded-2xl border border-app-success/30 bg-app-success/10 p-3 text-sm text-app-text">{message}</p> : null}
            {error ? <p className="rounded-2xl border border-app-danger/30 bg-app-danger/10 p-3 text-sm text-app-danger">{error}</p> : null}
            <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? "Sending..." : "Send reset link"}</Button>
          </form>
          <Link to="/login" className="mt-4 text-center text-sm font-semibold text-app-primary hover:underline">
            Back to login
          </Link>
        </Card>
        <SiteFooter />
      </main>
    </div>
  );
}
