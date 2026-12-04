import * as ImagePicker from "expo-image-picker";

export interface PickedFile { uri: string; name: string; mimeType: string }

/** Lets you pick a picture from your phone; aspect crops it (e.g. [1, 1] for icons). */
export async function pickImage(aspect?: [number, number]): Promise<PickedFile | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: !!aspect, aspect, quality: 0.9 });
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, name: a.fileName ?? "image.jpg", mimeType: a.mimeType ?? "image/jpeg" };
}
