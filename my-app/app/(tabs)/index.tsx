// app/index.tsx
import { Ionicons } from "@expo/vector-icons"; // หรือ Icon set อื่นที่ใช้อยู่
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>ManGo KUB</Text>

      {/* แบบที่ 1: ใช้ <Link> ครอบไอคอน/ปุ่มไว้ */}
      <Link href="/camera" asChild>
        <Pressable style={styles.cameraButton}>
          <Ionicons name="camera" size={32} color="#fff" />
          <Text style={styles.buttonText}>Open Camera</Text>
        </Pressable>
      </Link>

      {/* แบบที่ 2: หรือจะใช้ onPress + router.push ก็ได้เช่นกัน */}
      {/* 
      <Pressable style={styles.cameraButton} onPress={() => router.push('/camera')}>
        <Ionicons name="camera" size={32} color="#fff" />
      </Pressable> 
      */}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: 20,
  },
  cameraButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#007AFF",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    gap: 10,
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
});
