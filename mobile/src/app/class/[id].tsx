import { useLocalSearchParams } from "expo-router";
import { ClassDetailScreen } from "@/screens/Classes";
export default function ClassRoute() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  return <ClassDetailScreen key={id} id={+id} initialTab={tab} />;
}
