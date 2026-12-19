import * as DocumentPicker from "expo-document-picker";
import { Platform } from "react-native";
import type { WorkspaceFile } from "@kampushub/contracts/workspace";
import { api, apiBaseUrl } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

export async function uploadMobileWorkspaceFile(
  values: Record<string, string>,
) {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: true,
  });

  if (result.canceled) {
    return false;
  }

  const asset = result.assets[0];

  if (asset.size && asset.size > 10 * 1024 * 1024) {
    throw new Error("File maksimal 10 MB");
  }

  const form = new FormData();

  Object.entries(values).forEach(([key, value]) => {
    form.append(key, value);
  });

  if (Platform.OS === "web") {
    const file =
      asset.file ??
      (await fetch(asset.uri).then((response) => response.blob()));

    form.append("file", file, asset.name);
  } else {
    form.append("file", {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType ?? "application/octet-stream",
    } as unknown as Blob);
  }

  await api.post("/workspace/files", form, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
    timeout: 60000,
  });

  return true;
}

export async function openMobileWorkspaceFile(file: WorkspaceFile) {
  if (Platform.OS === "web") {
    const response = await api.get(`/workspace/files/${file.id}`, {
      responseType: "blob",
      timeout: 60000,
    });

    const url = URL.createObjectURL(response.data as Blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = file.name;
    anchor.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return;
  }

  const FileSystem = await import("expo-file-system/legacy");
  const Sharing = await import("expo-sharing");

  if (!FileSystem.cacheDirectory) {
    throw new Error("Penyimpanan cache tidak tersedia");
  }

  await api.get("/auth/me");

  const token = useAuthStore.getState().accessToken;

  if (!token) {
    throw new Error("Sesi pengguna tidak tersedia");
  }

  const name = file.name.replace(/[^\w.-]/g, "_");

  const destination = `${FileSystem.cacheDirectory}${file.id}-${name}`;

  try {
    const result = await FileSystem.downloadAsync(
      `${apiBaseUrl}/workspace/files/${file.id}`,
      destination,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );

    if (result.status !== 200) {
      throw new Error("File tidak dapat diunduh");
    }

    if (!(await Sharing.isAvailableAsync())) {
      throw new Error("Fitur membuka file tidak tersedia");
    }

    await Sharing.shareAsync(result.uri);
  } finally {
    await FileSystem.deleteAsync(destination, {
      idempotent: true,
    }).catch(() => undefined);
  }
}
