import { supabase } from "../../supabaseClient";
import { Button, Message } from "../../components/ui";
import { useSubmit } from "../../components/useSubmit";
import { api } from "../../lib/api";
import Table from "./Table";
import { useRows } from "./useRows";

const allNgos = () => supabase.from("ngos")
  .select("id, name, registration_no, address, status").order("created_at", { ascending: false }).order("id");
const allContacts = () => supabase.from("profiles")
  .select("id, full_name, phone").eq("role", "ngo").order("id");

const STATUS = { pending: "Waiting for review", approved: "Approved", rejected: "Rejected", suspended: "Suspended" };
const ACTIONS = {
  pending: [["approved", "Approve"], ["rejected", "Reject"]],
  approved: [["suspended", "Suspend"]],
  rejected: [["approved", "Approve"]],
  suspended: [["approved", "Approve"]],
};

export default function Ngos() {
  const { rows, error: loadError, reload } = useRows(allNgos);
  const { rows: contacts, error: contactError } = useRows(allContacts);
  const { busy, error, submit } = useSubmit();
  const contactOf = Object.fromEntries((contacts || []).map((c) => [c.id, c]));

  function review(ngo, status, label) {
    if (status !== "approved" && !window.confirm(`${label} ${ngo.name}?`)) return;
    submit(async () => {
      await api(`/api/admin/ngos/${ngo.id}/review`, { method: "POST", body: { status } });
      await reload();
    });
  }

  return (
    <div className="space-y-6">
      <Message error={error || loadError || contactError} />
      <Table rows={rows} empty="No NGOs have registered yet."
        columns={["Organisation", "Registration number", "Address", "Contact", "Status", "Actions"]}>
        {(n) => (
          <tr key={n.id}>
            <td>{n.name}</td>
            <td>{n.registration_no}</td>
            <td>{n.address}</td>
            <td>{contactOf[n.id]?.full_name}<br />{contactOf[n.id]?.phone}</td>
            <td>{STATUS[n.status]}</td>
            <td className="flex gap-2">
              {ACTIONS[n.status].map(([status, label]) => (
                <Button key={status} look={status === "approved" ? "primary" : "danger"} disabled={busy}
                  onClick={() => review(n, status, label)}>{label}</Button>
              ))}
            </td>
          </tr>
        )}
      </Table>
    </div>
  );
}
