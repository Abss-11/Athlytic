import { Link } from "react-router-dom";

const links = [
  { label: "Privacy", path: "/privacy" },
  { label: "Terms", path: "/terms" },
  { label: "Refunds", path: "/refunds" },
  { label: "Support", path: "/support" },
  { label: "Help / FAQ", path: "/help" },
  { label: "Changelog", path: "/changelog" },
];

export default function SiteFooter() {
  return (
    <footer className="mt-8 border-t border-app-border/70 pt-5 text-sm text-app-text-soft">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p>Athlytic performance context, not medical diagnosis.</p>
        <nav aria-label="Legal and support links" className="flex flex-wrap gap-x-4 gap-y-2">
          {links.map((link) => (
            <Link key={link.path} to={link.path} className="font-semibold transition hover:text-app-text">
              {link.label}
            </Link>
          ))}
          <a className="font-semibold transition hover:text-app-text" href="mailto:support@athlytic.app">
            Email support
          </a>
        </nav>
      </div>
    </footer>
  );
}
