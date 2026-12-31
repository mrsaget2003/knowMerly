import { Legal, legalMetadata } from "../../_legal/Legal";

export const metadata = legalMetadata("credits");

export default function Page() {
  return <Legal slug="credits" />;
}
