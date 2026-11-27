import { useLocalSearchParams } from "expo-router";
import { ThreadScreen } from "@/screens/Messages";
export default function ThreadRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ThreadScreen key={id} id={+id} />;
}
