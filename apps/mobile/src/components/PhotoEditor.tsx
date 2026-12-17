import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { removeTemporaryMedia } from "../lib/media";
import { IconButton } from "./ui";
import { PixelCanvas } from "./PixelCanvas";
import { editorDocument, type PhotoTool } from "../lib/editorDocument";

export function PhotoEditor({
  asset,
  initialTool,
  done,
  cancel,
}: {
  asset: ImagePickerAsset;
  initialTool: PhotoTool;
  done: (a: ImagePickerAsset) => void;
  cancel: () => void;
}) {
  const [html, setHtml] = useState(""),
    [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const context = ImageManipulator.manipulate(asset.uri);
      if (Math.max(asset.width, asset.height) > 1440)
        context.resize(
          asset.width > asset.height ? { width: 1440 } : { height: 1440 },
        );
      const result = await (
        await context.renderAsync()
      ).saveAsync({ base64: true, format: SaveFormat.JPEG, compress: 0.96 });
      if (result.uri !== asset.uri) void removeTemporaryMedia(result.uri);
      if (!result.base64 || !/^[A-Za-z0-9+/=]+$/.test(result.base64))
        throw new Error();
      if (alive) setHtml(editorDocument(result.base64, initialTool));
    })().catch(() => setError(true));
    return () => {
      alive = false;
    };
  }, [asset, initialTool]);
  return (
    <View style={{ flex: 1 }}>
      {error || !html ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          <View style={{ position: "absolute", top: 12, left: 12 }}>
            <IconButton
              name="close"
              variant="soft"
              label="Cancel edits"
              onPress={cancel}
            />
          </View>
          {!error && <ActivityIndicator color="#ffb4ca" />}
          <Text style={{ color: "white", textAlign: "center" }}>
            {error
              ? "Couldn’t edit this image. Try a different photo."
              : "Preparing photo…"}
          </Text>
        </View>
      ) : (
        <PixelCanvas
          html={html}
          receive={(data) => {
            if (data === "cancel") return cancel();
            try {
              const { uri, width, height } = JSON.parse(data);
              if (
                !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(uri) ||
                !(width > 0 && height > 0)
              )
                throw new Error();
              done({
                uri,
                width,
                height,
                mimeType: "image/jpeg",
                type: "image",
              });
            } catch {
              setError(true);
            }
          }}
        />
      )}
    </View>
  );
}
