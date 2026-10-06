import { pageData } from "@/lib/page-data";
import { notificationFeed } from "@/lib/notifications";
import { Shell } from "../components";
import NotificationCenter from "../notification-center";
export default async function Notifications() {
  const { user, organization } = await pageData(["owner"]);
  return (
    <Shell user={user} outlet={organization.outlet} active="/notifications">
      <div className="page-heading">
        <div>
          <span className="eyebrow">OWNER WORKSPACE</span>
          <h1>Notifications</h1>
          <p>All pumps.</p>
        </div>
      </div>
      <NotificationCenter
        fullPage
        initial={notificationFeed(organization, user)}
        scope={`${user.tenant}:${user.outlet}:${user.id}`}
      />
    </Shell>
  );
}
