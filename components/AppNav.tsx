import NavBar from "./NavBar";
import { UserMenu } from "./AuthBits";

/** Server wrapper: the user menu needs server-side Clerk config. */
export default function AppNav() {
  return <NavBar userMenu={<UserMenu />} />;
}
