import { useLocalSearchParams } from "expo-router";
import { StudentScreen } from "@/screens/Student";
export default function StudentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StudentScreen key={id} id={+id} />;
}
