import { Legal, legalMetadata } from "../../_legal/Legal";

export const metadata = legalMetadata("documentation");

export default function Page() {
  return <Legal slug="documentation" />;
}
