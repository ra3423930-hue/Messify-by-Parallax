import { useAuth } from "../auth/useAuth";
import { Card } from "../components/ui";

export default function StudentHome() {
  const { account } = useAuth();
  return (
    <Card title={`Welcome, ${account.full_name}`}>
      <p>You are logged in as a student. Meal choices and attendance will appear here.</p>
    </Card>
  );
}
