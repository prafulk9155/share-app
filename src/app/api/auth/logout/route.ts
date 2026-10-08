import { publicRoute } from "@/lib/api/handler";
import { authService } from "@/services/auth.service";

export const POST = publicRoute(async ({ session }) => {
  await authService.logout(session.token());
  session.clear();
  return { loggedOut: true };
});
