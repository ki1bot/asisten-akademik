import * as DocumentPicker from "expo-document-picker";
import { Platform } from "react-native";
import type { WorkspaceFile } from "@kampushub/contracts/workspace";
import { api, apiBaseUrl } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

const maximumFileSize = 10 * 1024 * 1024;

export async function uploadMobileWorkspaceFile(
  values: Record<string, string>,
): Promise<boolean> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: true,
  });

  if (result.canceled) {
    return false;
  }

  const asset = result.assets[0];

  if (!asset) {
    throw new Error("File tidak ditemukan");
  }

  if (
    typeof asset.size === "number" &&
    (asset.size === 0 || asset.size > maximumFileSize)
  ) {
    throw new Error("File kosong atau melebihi 10 MB");
  }

  const form = new FormData();

  for (const [key, value] of Object.entries(values)) {
    form.append(key, value);
  }

  if (Platform.OS === "web") {
    let file: Blob | undefined = asset.file;

    if (!file) {
      const response = await fetch(asset.uri);

      if (!response.ok) {
        throw new Error("File tidak dapat dibaca");
      }

      file = await response.blob();
    }

    if (!file) {
      throw new Error("File tidak tersedia");
    }

    if (file.size === 0 || file.size > maximumFileSize) {
      throw new Error("File kosong atau melebihi 10 MB");
    }

    form.append("file", file, asset.name);
  } else {
    if (!asset.uri) {
      throw new Error("Lokasi file tidak tersedia");
    }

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

export async function openMobileWorkspaceFile(
  file: WorkspaceFile,
): Promise<void> {
  if (Platform.OS === "web") {
    const response = await api.get<Blob>(`/workspace/files/${file.id}`, {
      responseType: "blob",
      timeout: 60000,
    });

    if (!(response.data instanceof Blob)) {
      throw new Error("Respons file tidak valid");
    }

    const url = URL.createObjectURL(response.data);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = file.name;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);

    return;
  }

  const FileSystem = await import("expo-file-system/legacy");
  const Sharing = await import("expo-sharing");

  const cacheDirectory = FileSystem.cacheDirectory;

  if (!cacheDirectory) {
    throw new Error("Penyimpanan cache tidak tersedia");
  }

  await api.get("/auth/me");

  const token = useAuthStore.getState().accessToken;

  if (!token) {
    throw new Error("Sesi pengguna tidak tersedia");
  }

  const name = file.name.replace(/[^\w.-]/g, "_") || "document";

  const destination = `${cacheDirectory}${file.id}-${name}`;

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

    const sharingAvailable = await Sharing.isAvailableAsync();

    if (!sharingAvailable) {
      throw new Error("Fitur membuka file tidak tersedia");
    }

    await Sharing.shareAsync(result.uri);
  } finally {
    await FileSystem.deleteAsync(destination, {
      idempotent: true,
    }).catch(() => undefined);
  }
}
