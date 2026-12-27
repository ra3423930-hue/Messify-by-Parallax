import { NavLink, Outlet } from "react-router-dom";

const PAGES = [["students", "Students"], ["staff", "Staff"], ["ngos", "NGOs"]];

export default function AdminLayout() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-stone-900">Admin Dashboard</h1>
      <nav aria-label="Admin pages" className="flex gap-2 border-b border-stone-200">
        {PAGES.map(([path, label]) => (
          <NavLink key={path} to={path} className={({ isActive }) =>
            `-mb-px border-b-2 px-3 py-2 text-sm font-medium ${isActive
              ? "border-emerald-700 text-emerald-800" : "border-transparent text-stone-600 hover:text-stone-900"}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
