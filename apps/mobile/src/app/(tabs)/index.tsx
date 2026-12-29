import { CollectionScreen } from "../../screens/CollectionScreen.tsx";
import { LoginScreen } from "../../screens/LoginScreen.tsx";
import { useSession } from "../../Session.tsx";

export default function Index() {
  return useSession().home ? <CollectionScreen /> : <LoginScreen />;
}
