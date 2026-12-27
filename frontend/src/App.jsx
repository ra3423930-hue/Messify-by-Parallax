import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import RequireRole from "./auth/RequireRole";
import Layout from "./components/Layout";
import { Card } from "./components/ui";
import AdminLayout from "./pages/admin/AdminLayout";
import Ngos from "./pages/admin/Ngos";
import Staff from "./pages/admin/Staff";
import Students from "./pages/admin/Students";
import Home from "./pages/Home";
import Login from "./pages/Login";
import NgoHome from "./pages/NgoHome";
import RegisterNgo from "./pages/RegisterNgo";
import RegisterStudent from "./pages/RegisterStudent";
import SetPassword from "./pages/SetPassword";
import StaffHome from "./pages/StaffHome";
import StudentHome from "./pages/StudentHome";
import { supabase } from "./supabaseClient";

// Without frontend/.env only the menu works.
function LoginReady() {
  if (supabase) return <Outlet />;
  return (
    <Card title="Login is not set up yet">
      <p>The project owner needs to fill in frontend/.env first. The menu still works.</p>
    </Card>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route element={<LoginReady />}>
          <Route path="login" element={<Login />} />
          <Route path="set-password" element={<SetPassword />} />
          <Route path="register/student" element={<RegisterStudent />} />
          <Route path="register/ngo" element={<RegisterNgo />} />
          <Route element={<RequireRole role="student" />}><Route path="student" element={<StudentHome />} /></Route>
          <Route element={<RequireRole role="staff" />}><Route path="staff" element={<StaffHome />} /></Route>
          <Route element={<RequireRole role="ngo" />}><Route path="ngo" element={<NgoHome />} /></Route>
          <Route element={<RequireRole role="admin" />}>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="students" replace />} />
              <Route path="students" element={<Students />} />
              <Route path="staff" element={<Staff />} />
              <Route path="ngos" element={<Ngos />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Card title="Page not found"><p>Check the address, or go back to the menu.</p></Card>} />
      </Route>
    </Routes>
  );
}
