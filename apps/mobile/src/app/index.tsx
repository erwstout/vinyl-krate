import { ConnectionScreen } from "../screens/ConnectionScreen.tsx";
import { LoginScreen } from "../screens/LoginScreen.tsx";
import { useSession } from "../Session.tsx";

export default function Index() {
  const { home, api } = useSession();
  return home && api ? <ConnectionScreen home={home} api={api} /> : <LoginScreen />;
}
