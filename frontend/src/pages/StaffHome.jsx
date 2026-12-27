import { useAuth } from "../auth/useAuth";
import { Card } from "../components/ui";

export default function StaffHome() {
  const { account } = useAuth();
  return (
    <Card title={`Welcome, ${account.full_name}`}>
      <p>You are logged in as mess staff. The attendance QR and food quantities will appear here.</p>
    </Card>
  );
}
