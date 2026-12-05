import { renderAuthPage } from "./authEntry";

export const metadata = { title: "Log in · ExploreTime" };

export default function LoginPage({ searchParams }) {
  return renderAuthPage("login", searchParams);
}
