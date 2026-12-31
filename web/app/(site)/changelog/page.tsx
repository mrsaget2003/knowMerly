import { Legal, legalMetadata } from "../../_legal/Legal";

export const metadata = legalMetadata("changelog");

export default function Page() {
  return <Legal slug="changelog" />;
}
