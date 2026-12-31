import { Legal, legalMetadata } from "../../_legal/Legal";

export const metadata = legalMetadata("usage");

export default function Page() {
  return <Legal slug="usage" />;
}
