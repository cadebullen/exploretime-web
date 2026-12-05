import { renderAuthPage } from "../login/authEntry";

export const metadata = { title: "Create an account · ExploreTime" };

export default function SignupPage({ searchParams }) {
  return renderAuthPage("signup", searchParams);
}
