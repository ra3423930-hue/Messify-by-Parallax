import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { useAuth } from "../../auth/useAuth";
import { Button, Card, Field, Message } from "../../components/ui";
import { useSubmit } from "../../components/useSubmit";
import { api } from "../../lib/api";
import Table from "./Table";
import { useRows } from "./useRows";

const EMPTY = { full_name: "", email: "", phone: "", role: "staff" };
const allStaff = () => supabase.from("profiles")
  .select("id, full_name, phone, role, is_active").in("role", ["staff", "admin"]).order("full_name").order("id");

export default function Staff() {
  const { userId } = useAuth();
  const { rows, error: loadError, reload } = useRows(allStaff);
  const [form, setForm] = useState(EMPTY);
  const [saved, setSaved] = useState("");
  const { busy, error, submit } = useSubmit();

  function add(event) {
    event.preventDefault();
    if (form.role === "admin"
      && !window.confirm(`Make ${form.email} an admin? They will have full access to the Admin Dashboard.`)) return;
    setSaved("");
    submit(async () => {
      const person = await api("/api/admin/staff", { method: "POST", body: form });
      setForm(EMPTY);
      setSaved(`${person.full_name} was added. Ask them to open Log in, then "Set a password".`);
      await reload();
    });
  }

  function setActive(person, active) {
    if (!active && !window.confirm(`Deactivate ${person.full_name}? They will lose access.`)) return;
    setSaved("");
    submit(async () => {
      await api(`/api/admin/accounts/${person.id}/active`, { method: "PATCH", body: { active } });
      await reload();
    });
  }

  const field = (name) => ({
    value: form[name], required: true,
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <div className="space-y-6">
      <Card wide title="Add staff or an admin">
        <form onSubmit={add} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Full name" {...field("full_name")} />
            <Field label="Email" type="email" hint="Check it carefully: its owner gets access" {...field("email")} />
            <Field label="Phone number" type="tel" {...field("phone")} />
          </div>
          <fieldset className="flex gap-6 text-sm">
            <legend className="mb-1 font-medium text-stone-700">Role</legend>
            {[["staff", "Mess staff"], ["admin", "Admin"]].map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="role" className="accent-emerald-700" checked={form.role === value}
                  onChange={() => setForm({ ...form, role: value })} />
                {label}
              </label>
            ))}
          </fieldset>
          <Message error={error}>{saved}</Message>
          <Button type="submit" disabled={busy}>{busy ? "Working…" : "Add account"}</Button>
        </form>
      </Card>
      <Message error={loadError} />
      <Table rows={rows} empty="No staff yet." columns={["Name", "Phone", "Role", "Status", "Actions"]}>
        {(p) => (
          <tr key={p.id}>
            <td>{p.full_name}</td>
            <td>{p.phone || "–"}</td>
            <td>{p.role === "admin" ? "Admin" : "Mess staff"}</td>
            <td>{p.is_active ? "Active" : "Deactivated"}</td>
            <td>
              {p.id === userId ? "You" : (
                <Button look={p.is_active ? "danger" : "plain"} disabled={busy} onClick={() => setActive(p, !p.is_active)}>
                  {p.is_active ? "Deactivate" : "Activate"}
                </Button>
              )}
            </td>
          </tr>
        )}
      </Table>
    </div>
  );
}
