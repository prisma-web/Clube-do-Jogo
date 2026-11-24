import { removeTestData } from "./cleanup";
import { ACCOUNT_PREFIX } from "./support";

export default async function globalTeardown() {
  if (process.env.CLUBE_E2E_KEEP_DATA) return;
  const removed = await removeTestData(ACCOUNT_PREFIX);
  console.log(
    `E2E cleanup: ${removed.users} accounts and ${removed.clubs} clubs removed`,
  );
}
