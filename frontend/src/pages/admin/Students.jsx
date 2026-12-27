import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { Button, Card, Field, Message } from "../../components/ui";
import { useSubmit } from "../../components/useSubmit";
import { isPecEmail } from "../../lib/account";
import { describeError } from "../../lib/messages";
import Table from "./Table";
import { useRows } from "./useRows";

const EMPTY = { roll_number: "", full_name: "", pec_email: "" };
const allStudents = () => supabase.from("students")
  .select("id, roll_number, full_name, pec_email, profile_id, is_active").order("roll_number");

export default function Students() {
  const { rows, error: loadError, reload } = useRows(allStudents);
  const [form, setForm] = useState(EMPTY); // has an id when editing
  const [search, setSearch] = useState("");
  const [saved, setSaved] = useState("");
  const { busy, error, submit } = useSubmit();

  // The database checks again that this person is an admin.
  async function write(id, values) {
    const table = supabase.from("students");
    const query = id ? table.update(values).eq("id", id) : table.insert(values);
    const { error: failure } = await query.select("id").single();
    if (failure) throw new Error(describeError(failure));
    await reload();
  }

  function save(event) {
    event.preventDefault();
    setSaved("");
    submit(async () => {
      const values = {
        roll_number: form.roll_number.trim().toUpperCase(),
        full_name: form.full_name.trim(),
        pec_email: form.pec_email.trim().toLowerCase(),
      };
      if (!isPecEmail(values.pec_email)) throw new Error("The email must end with @pec.edu.in.");
      await write(form.id, values);
      setForm(EMPTY);
      setSaved(`${values.full_name} was saved.`);
    });
  }

  function setActive(student, active) {
    if (!active && !window.confirm(`Deactivate ${student.full_name}? They will lose access.`)) return;
    setSaved("");
    submit(() => write(student.id, { is_active: active }));
  }

  const field = (name) => ({
    value: form[name], required: true,
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  const find = search.trim().toLowerCase();
  const shown = rows?.filter((s) =>
    [s.roll_number, s.full_name, s.pec_email].some((value) => value.toLowerCase().includes(find)));

  return (
    <div className="space-y-6">
      <Card wide title={form.id ? "Edit student" : "Add a student"}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Roll number" {...field("roll_number")} />
            <Field label="Full name" {...field("full_name")} />
            <Field label="PEC email" type="email" disabled={Boolean(form.profile_id)}
              hint={form.profile_id ? "Cannot change after registration" : undefined} {...field("pec_email")} />
          </div>
          <Message error={error}>{saved}</Message>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{form.id ? "Save changes" : "Add student"}</Button>
            {form.id && <Button look="plain" onClick={() => setForm(EMPTY)}>Cancel</Button>}
          </div>
        </form>
      </Card>
      <Message error={loadError} />
      <Field label="Search students" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      <Table rows={shown} empty={find ? "No matching students." : "No students yet. Add the first one above."}
        columns={["Roll number", "Name", "Email", "Status", "Actions"]}>
        {(s) => (
          <tr key={s.id}>
            <td>{s.roll_number}</td>
            <td>{s.full_name}</td>
            <td>{s.pec_email}</td>
            <td>{!s.is_active ? "Deactivated" : s.profile_id ? "Registered" : "Not registered yet"}</td>
            <td className="flex gap-2">
              <Button look="plain" disabled={busy} onClick={() => { setSaved(""); setForm(s); }}>Edit</Button>
              <Button look={s.is_active ? "danger" : "plain"} disabled={busy} onClick={() => setActive(s, !s.is_active)}>
                {s.is_active ? "Deactivate" : "Activate"}
              </Button>
            </td>
          </tr>
        )}
      </Table>
    </div>
  );
}
