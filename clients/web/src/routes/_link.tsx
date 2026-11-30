import { createFileRoute, Outlet } from "@tanstack/react-router";
import { CardPage } from "../components/CardPage";

/**
 * The pages that emailed links open. Unlike the signed-out pages, they never send a signed-in
 * person elsewhere: a link opened on a computer where someone else is signed in still has to
 * work, such as a new manager's invitation on the PC the admin is using.
 */
export const Route = createFileRoute("/_link")({ component: EmailedLink });

function EmailedLink() {
  return (
    <CardPage>
      <Outlet />
    </CardPage>
  );
}
