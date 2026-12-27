export const isPecEmail = (email) => email.trim().toLowerCase().endsWith("@pec.edu.in");

// The page a logged-in person should see. The role comes from the backend.
export function homeFor(account) {
  if (account.status === "unregistered") {
    return isPecEmail(account.email) ? "/register/student" : "/register/ngo";
  }
  return `/${account.role}`;
}
