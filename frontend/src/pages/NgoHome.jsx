import { useAuth } from "../auth/useAuth";
import { Button, Card } from "../components/ui";

const WAITING = {
  pending: ["Waiting for approval", "The mess admin is reviewing your details. You will be able to receive food offers after approval."],
  rejected: ["Registration not approved", "The mess admin did not approve this registration. Please contact them for details."],
  suspended: ["Account suspended", "You cannot receive food offers at the moment. Please contact the mess admin."],
};

export default function NgoHome() {
  const { account, refresh } = useAuth();
  if (account.status !== "active") {
    const [title, text] = WAITING[account.status];
    return (
      <Card title={title}>
        <p>{text}</p>
        <Button look="plain" onClick={refresh}>Check again</Button>
      </Card>
    );
  }
  return (
    <Card title={`Welcome, ${account.full_name}`}>
      <p>Your NGO is approved. Food offers will appear here.</p>
    </Card>
  );
}
