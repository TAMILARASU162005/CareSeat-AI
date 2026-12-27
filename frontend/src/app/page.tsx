import { existsSync } from "node:fs";
import path from "node:path";

import { CareSeatWorkspace } from "@/components/CareSeatWorkspace";

export default function HomePage() {
  const hasLogo = existsSync(
    path.join(process.cwd(), "public", "careseat-logo.png")
  );
  return <CareSeatWorkspace hasLogo={hasLogo} />;
}
