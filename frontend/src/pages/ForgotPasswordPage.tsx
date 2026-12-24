import { Link } from "react-router-dom";
import Card from "../components/ui/Card";
import SiteFooter from "../components/layout/SiteFooter";

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-app px-4 py-6 md:px-6">
      <main className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-md flex-col justify-center">
        <Card className="p-8">
          <p className="field-label">Account access</p>
          <h1 className="mt-3 text-4xl font-bold text-app-text">Forgot your password?</h1>
          <p className="mt-4 text-sm leading-7 text-app-text-soft">
            Automated reset emails are not enabled yet. Contact support from your account email and we will help you reset access securely.
          </p>
          <a
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-app-primary px-5 py-3 text-sm font-semibold text-white shadow-lift transition hover:brightness-110"
            href="mailto:support@athlytic.app?subject=Athlytic%20password%20reset"
          >
            Contact support
          </a>
          <Link to="/login" className="mt-4 text-center text-sm font-semibold text-app-primary hover:underline">
            Back to login
          </Link>
        </Card>
        <SiteFooter />
      </main>
    </div>
  );
}
