import { Camera, CameraType, CameraView } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Button from "../../src/components/Button";

interface Detection {
  class_id: number;
  class_name: string;
  confidence: number;
  box: [number, number, number, number];
  variety_parent?: string;
}

export default function HomeScreen() {
  const [hasCameraPermission, setHasCameraPermissions] = useState<
    boolean | null
  >(null);
  const [image, setImage] = useState<string | null>(null);
  const [type, setType] = useState<CameraType>("back");
  type FlashMode = "off" | "on" | "auto";
  const [flash, setFlash] = useState<FlashMode>("off");
  const cameraRef = useRef<CameraView>(null);
  const [loading, setLoading] = useState(false);
  const [naturalSize, setNaturalSize] = useState({ width: 1, height: 1 });
  const [imageLayout, setImageLayout] = useState({ width: 0, height: 0 });

  // แยก State ตามข้อมูลที่ได้รับจาก FastAPI ใหม่
  const [varieties, setVarieties] = useState<Detection[]>([]);
  const [defects, setDefects] = useState<Detection[]>([]);

  useEffect(() => {
    (async () => {
      const cameraState = await Camera.requestCameraPermissionsAsync();
      setHasCameraPermissions(cameraState.status === "granted");
    })();
  }, []);

  const clearResults = () => {
    setVarieties([]);
    setDefects([]);
  };

  // ฟังก์ชันสำหรับถ่ายภาพด้วยกล้อง
  const takePicture = async () => {
    if (cameraRef.current) {
      try {
        const data = await cameraRef.current.takePictureAsync();
        if (data?.uri) {
          setImage(data.uri);
          setNaturalSize({ width: data.width, height: data.height });
          clearResults();
        }
      } catch (e) {
        console.log(e);
      }
    }
  };

  // ฟังก์ชันสำหรับเลือกรูปภาพจาก Gallery
  const pickImage = async () => {
    const permissionResult =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permissionResult.granted === false) {
      Alert.alert(
        "Permission required",
        "กรุณ่อนุญาตให้แอปเข้าถึงคลังภาพเพื่อเลือกรูป",
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      const selectedAsset = result.assets[0];
      setImage(selectedAsset.uri);

      setNaturalSize({
        width: selectedAsset.width || 1,
        height: selectedAsset.height || 1,
      });

      clearResults();
    }
  };

  const SentAI = async () => {
    if (!image || loading) return;

    setLoading(true);

    try {
      const base64Image = await FileSystem.readAsStringAsync(image, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const response = await fetch("http://192.168.1.36:8000/predict", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          image: base64Image,
        }),
      });

      const result = await response.json();
      console.log("AI Result:", result);

      if (response.ok && result.status === "success") {
        setVarieties(result.varieties || []);
        setDefects(result.defects || []);
      } else {
        Alert.alert("Error", result.detail || "AI ไม่สามารถประมวลผลรูปภาพได้");
      }
    } catch (error) {
      console.log("Error sending image:", error);
      Alert.alert("Error", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ AI ได้");
    } finally {
      setLoading(false);
    }
  };

  // คำนวณ Scale และ Offset สำหรับ resizeMode="contain"
  const scale = Math.min(
    imageLayout.width / naturalSize.width,
    imageLayout.height / naturalSize.height,
  );

  const displayedWidth = naturalSize.width * scale;
  const displayedHeight = naturalSize.height * scale;

  const offsetX = (imageLayout.width - displayedWidth) / 2;
  const offsetY = (imageLayout.height - displayedHeight) / 2;

  if (hasCameraPermission === false) {
    return (
      <View style={styles.container}>
        <Text style={{ color: "#fff", textAlign: "center" }}>
          No access to Camera
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.cameraContainer}>
        {!image ? (
          <CameraView
            style={styles.camera}
            facing={type}
            flash={flash}
            ref={cameraRef}
          />
        ) : (
          <View style={{ flex: 1, position: "relative" }}>
            <Image
              source={{ uri: image }}
              style={styles.camera}
              resizeMode="contain"
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                setImageLayout({ width, height });
              }}
            />

            {/* 1. วาด Bounding Box สายพันธุ์ (กรอบสีเขียว) */}
            {varieties?.map((item, index) => {
              const [xmin, ymin, xmax, ymax] = item.box;

              const left = xmin * scale + offsetX;
              const top = ymin * scale + offsetY;
              const width = (xmax - xmin) * scale;
              const height = (ymax - ymin) * scale;

              return (
                <View
                  key={`variety-${index}`}
                  style={[
                    styles.boundingBox,
                    {
                      left,
                      top,
                      width,
                      height,
                      borderColor: "#00FF00",
                      backgroundColor: "rgba(0, 255, 0, 0.15)",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.boxLabel,
                      { backgroundColor: "#00FF00", color: "#000" },
                    ]}
                  >
                    {item.class_name} {(item.confidence * 100).toFixed(0)}%
                  </Text>
                </View>
              );
            })}

            {/* 2. วาด Bounding Box ตำหนิ (กรอบสีแดง) */}
            {defects?.map((item, index) => {
              const [xmin, ymin, xmax, ymax] = item.box;

              const left = xmin * scale + offsetX;
              const top = ymin * scale + offsetY;
              const width = (xmax - xmin) * scale;
              const height = (ymax - ymin) * scale;

              return (
                <View
                  key={`defect-${index}`}
                  style={[
                    styles.boundingBox,
                    {
                      left,
                      top,
                      width,
                      height,
                      borderColor: "#FF0000",
                      backgroundColor: "rgba(255, 0, 0, 0.15)",
                    },
                  ]}
                >
                  <Text style={styles.boxLabel}>
                    {item.class_name} {(item.confidence * 100).toFixed(0)}%
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {loading && (
        <ActivityIndicator
          size="large"
          color="#0000ff"
          style={{ marginVertical: 10 }}
        />
      )}

      <View style={styles.buttonContainer}>
        {image ? (
          <View style={styles.actionRow}>
            <Button
              title={"Re-take"}
              icon="retweet"
              onPress={() => {
                setImage(null);
                clearResults();
              }}
              color={"#fff"}
            />
            <Button
              title={"Sent AI"}
              icon="check"
              onPress={SentAI}
              color={"#fff"}
            />
          </View>
        ) : (
          <View style={styles.actionRow}>
            <Button
              title={"Pick Image"}
              onPress={pickImage}
              icon="images"
              color={"#fff"}
            />
            <Button
              title={"Take Photo"}
              onPress={takePicture}
              icon="camera"
              color={"#fff"}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  cameraContainer: {
    flex: 1,
  },
  camera: {
    flex: 1,
  },
  buttonContainer: {
    paddingVertical: 20,
    paddingHorizontal: 20,
    backgroundColor: "#000",
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
  },
  boundingBox: {
    position: "absolute",
    borderWidth: 2,
  },
  boxLabel: {
    color: "#FFF",
    backgroundColor: "#FF0000",
    fontSize: 10,
    paddingHorizontal: 2,
  },
});