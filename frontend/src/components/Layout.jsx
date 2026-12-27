import { Link, Outlet } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { homeFor } from "../lib/account";
import { Button } from "./ui";

export default function Layout() {
  const { loggedIn, account, logOut } = useAuth();
  const link = "rounded-lg px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100";
  return (
    <div className="min-h-screen bg-stone-50 text-stone-800">
      <header className="border-b border-stone-200 bg-white">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-3">
          <Link to="/" className="mr-auto text-lg font-semibold text-stone-900">Messify 🍽️</Link>
          {account && <Link to={homeFor(account)} className={link}>{account.full_name || "My account"}</Link>}
          {loggedIn
            ? <Button look="plain" onClick={logOut}>Log out</Button>
            : <Link to="/login" className={link}>Log in</Link>}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8"><Outlet /></main>
    </div>
  );
}
