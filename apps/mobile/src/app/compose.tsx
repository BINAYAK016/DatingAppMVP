import { maxMomentPhotoHeight, momentPhotoRatio } from "../lib/momentPhoto";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChatCamera } from "../components/ChatCamera";
import { PhotoEditor } from "../components/PhotoEditor";
import { ProfilePhotoCropper } from "../components/ProfilePhotoCropper";
import type { CropRect } from "../lib/profileCrop";
import { NearbyChooser } from "../components/NearbyControl";
import { useTheme, themedStyles } from "../theme";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { randomUUID } from "expo-crypto";
import {
  pickMedia,
  recoverPickedMedia,
  autoOpenCamera,
  releasePickedMedia,
  cameraHint,
} from "../lib/media";
import type * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  Avatar,
  BottomSheet,
  Button,
  Header,
  Icon,
  IconButton,
  Page,
} from "../components/ui";
import { useStore } from "../lib/store";
import { useMediaVisible } from "../lib/useMediaVisible";
import { uploadMedia } from "../lib/uploadMedia";

export default function Compose() {
  const { C, s } = useTheme();
  const styles = useStyles();

  const {
    kind = "post",
    target,
    camera,
  } = useLocalSearchParams<{
    kind?: string;
    target?: string;
    camera?: string;
  }>();
  const st = useStore(),
    navigation = useNavigation();
  const [nearbyArea, setNearbyArea] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const post = kind === "post";
  const showToast = st.toast;
  const story = kind === "story";
  const profile = kind === "avatar" || kind === "gallery";
  const cropRef = useRef<CropRect>(null);
  const [framing, setFraming] = useState(false);
  const [viewfinder, setViewfinder] = useState(false);
  const [body, setBody] = useState("");
  const [assets, setAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const previousAssets = useRef<ImagePicker.ImagePickerAsset[]>([]);
  useEffect(() => {
    for (const old of previousAssets.current)
      if (!assets.some((item) => item.uri === old.uri)) releasePickedMedia(old);
    previousAssets.current = assets;
  }, [assets]);
  useEffect(
    () => () => {
      previousAssets.current.forEach(releasePickedMedia);
    },
    [],
  );
  const [selected, setSelected] = useState(0),
    [busy, setBusy] = useState(false),
    [picking, setPicking] = useState(false);
  const [stage, setStage] = useState(""),
    [progress, setProgress] = useState(0),
    [sent, setSent] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const pendingAction = useRef<
    Parameters<typeof navigation.dispatch>[0] | null
  >(null);
  const uploads = useRef(new Map<string, string>()),
    controller = useRef<AbortController | null>(null);
  const pickingRef = useRef(false),
    cameraOpened = useRef(false);
  const [clientId, setClientId] = useState(() => randomUUID());
  const mutable = !busy && !picking;
  const limit = kind === "post" ? 6 : 1;
  const needsMedia = ["snap", "avatar", "gallery", "message"].includes(kind);
  const captionLimit = kind === "snap" ? 140 : kind === "story" ? 300 : 2000;
  const updateDraft = () => setClientId(randomUUID());
  usePreventRemove(
    !!st.token &&
      !sent &&
      !leaving &&
      (busy || !!body.trim() || !!assets.length),
    ({ data }) => {
      pendingAction.current = data.action;
      setDiscard(true);
    },
  );
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (leaving && pendingAction.current)
      navigation.dispatch(pendingAction.current);
  }, [leaving, navigation]);
  const accept = useCallback(
    (result: ImagePicker.ImagePickerResult, append = false) => {
      if (result.canceled) return;
      const picked = result.assets;
      if (
        profile &&
        picked.some((a) => a.type !== "video" && !(a.width > 0 && a.height > 0))
      ) {
        picked.forEach(releasePickedMedia);
        throw new Error("This photo couldn’t open. Choose a different photo.");
      }
      if (
        picked.some(
          (a) =>
            a.type === "video" &&
            ((a.fileSize || 0) > 20 * 1024 * 1024 || (a.duration || 0) > 30000),
        )
      )
        throw new Error("Choose a shorter video, up to 30 seconds.");
      if (picked.some((a) => a.type === "video") && picked.length > 1)
        throw new Error("Choose photos together, or one video.");
      setAssets((previous) => {
        const next =
          append &&
          !picked.some((a) => a.type === "video") &&
          !previous.some((a) => a.type === "video")
            ? [...previous, ...picked]
            : picked;
        return [...new Map(next.map((a) => [a.uri, a])).values()].slice(
          0,
          limit,
        );
      });
      setSelected(0);
      setClientId(randomUUID());
    },
    [limit, profile],
  );
  const capture = useCallback(
    (asset: ImagePicker.ImagePickerAsset) => {
      try {
        accept({ canceled: false, assets: [asset] });
        setViewfinder(false);
        setEditing(asset.type !== "video");
      } catch (e: any) {
        releasePickedMedia(asset);
        showToast(e.message);
      }
    },
    [accept, showToast],
  );
  const pick = useCallback(
    async (mode: "photos" | "video" | "camera" | "record") => {
      if (pickingRef.current) return;
      pickingRef.current = true;
      setPicking(true);
      try {
        const nativeCamera = mode === "camera" || mode === "record";
        const video = mode === "video" || mode === "record";
        const options: ImagePicker.ImagePickerOptions = {
          mediaTypes: video ? ["videos"] : ["images"],
          quality: 0.85,
          videoMaxDuration: 30,
          allowsEditing: false,
          allowsMultipleSelection: !nativeCamera && kind === "post" && !video,
          orderedSelection: true,
          selectionLimit:
            kind === "post" && !video ? Math.max(1, 6 - assets.length) : 1,
        };
        accept(
          await pickMedia(options, nativeCamera),
          !nativeCamera && kind === "post" && !video,
        );
      } catch (e: any) {
        st.toast(e.message);
      } finally {
        pickingRef.current = false;
        setPicking(false);
      }
    },
    [st, kind, assets.length, accept],
  );
  useEffect(() => {
    if (cameraOpened.current) return;
    cameraOpened.current = true;
    void (async () => {
      const pending = await recoverPickedMedia();
      if (pending && !pending.canceled) {
        accept(pending);
        return;
      }
      if (camera === "photo" && kind === "snap" && autoOpenCamera)
        await pick("camera");
    })().catch(() =>
      st.toast("Your camera couldn’t open. You can still choose a photo."),
    );
  }, [camera, kind, pick, accept, st]);
  const crop = async () => {
    const asset = assets[selected];
    if (!asset || asset.type === "video" || !asset.width || !asset.height)
      return;
    setPicking(true);
    try {
      const side = Math.min(asset.width, asset.height);
      const context = ImageManipulator.manipulate(asset.uri);
      context.crop({
        originX: Math.floor((asset.width - side) / 2),
        originY: Math.floor((asset.height - side) / 2),
        width: side,
        height: side,
      });
      const result = await (
        await context.renderAsync()
      ).saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
      setAssets((items) =>
        items.map((a, i) =>
          i === selected
            ? {
                ...a,
                ...result,
                file: undefined,
                mimeType: "image/jpeg",
                fileName: "photo.jpg",
              }
            : a,
        ),
      );
      updateDraft();
    } catch {
      st.toast("We couldn’t crop this photo. Try another one.");
    } finally {
      setPicking(false);
    }
  };
  const move = (direction: number) => {
    const destination = selected + direction;
    if (destination < 0 || destination >= assets.length) return;
    setAssets((items) => {
      const next = [...items];
      [next[selected], next[destination]] = [next[destination], next[selected]];
      return next;
    });
    setSelected(destination);
    updateDraft();
  };
  const publish = async () => {
    if (busy || !st.token) return;
    setBusy(true);
    controller.current = new AbortController();
    try {
      const mediaIds: string[] = [];
      for (const [index, asset] of assets.entries()) {
        const rect =
          profile && asset.type !== "video" ? cropRef.current : undefined;
        if (rect === null)
          throw new Error("Wait for the photo preview and try again.");
        const key = rect ? JSON.stringify([asset.uri, rect]) : asset.uri;
        let id = uploads.current.get(key);
        if (!id) {
          setProgress(0);
          setStage(
            `Uploading ${assets.length > 1 ? `photo ${index + 1} of ${assets.length}` : asset.type === "video" ? "video" : "photo"}`,
          );
          const media = await uploadMedia(
            st.url,
            st.token,
            asset,
            (fraction) => {
              setProgress(fraction);
              if (fraction >= 1)
                setStage(
                  asset.type === "video"
                    ? "Getting your video ready…"
                    : "Getting your photo ready…",
                );
            },
            controller.current.signal,
            undefined,
            rect,
          );
          id = media.id;
          uploads.current.set(key, id);
        }
        mediaIds.push(id);
      }
      if (controller.current.signal.aborted)
        throw new Error("Upload cancelled.");
      setStage(kind === "post" ? "Posting…" : "Sending…");
      const mediaId = mediaIds[0];
      if (kind === "gallery") await st.request("/profile/media", { mediaId });
      else if (kind === "avatar")
        await st.request("/profile/photo", { mediaId });
      else if (kind === "message")
        await st.request(`/chat/${target}`, { body, mediaId, clientId });
      else if (kind === "snap")
        await st.request(`/snaps/${target}`, { mediaId, caption: body });
      else if (kind === "story")
        await st.request("/stories", { body, mediaId });
      else
        await st.request("/posts", {
          body,
          mediaIds,
          clientId,
          nearbyArea,
          locationConfirmed: !!nearbyArea,
        });
      setSent(true);
      await st.refresh();
      st.toast(
        kind === "post"
          ? "Posted to your matches."
          : kind === "snap"
            ? "Snap sent."
            : kind === "story"
              ? "Story shared."
              : kind === "message"
                ? "Message sent."
                : "Profile photo saved.",
      );
    } catch (e: any) {
      st.toast(e.message);
    } finally {
      setBusy(false);
      setStage("");
    }
  };
  useEffect(() => {
    if (sent) router.back();
  }, [sent]);
  const asset = assets[selected];
  const adjustingPhoto = profile && asset && asset.type !== "video";
  const title =
    kind === "post"
      ? "New moment"
      : kind === "snap"
        ? "Send a snap"
        : kind === "story"
          ? "Your story"
          : kind === "message"
            ? "Photo or video"
            : "Your profile photo";
  return (
    <Page
      scrollEnabled={!framing}
      footer={
        (!post || busy) && (
          <View style={{ gap: 10 }}>
            {busy && (
              <>
                <View style={[s.row, { justifyContent: "center" }]}>
                  <ActivityIndicator size="small" color={C.brandTextOnTint} />
                  <Text style={s.small}>
                    {stage}
                    {progress > 0 && progress < 1
                      ? ` · ${Math.round(progress * 100)}%`
                      : ""}
                  </Text>
                </View>
                <View style={styles.progress}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round(progress * 100)}%` },
                    ]}
                  />
                </View>
              </>
            )}
            {!post && (
              <Button
                title={
                  busy
                    ? "One moment…"
                    : kind === "snap"
                      ? "Send snap"
                      : kind === "message"
                        ? "Send to this match"
                        : kind === "story"
                          ? "Share story"
                          : kind === "gallery"
                            ? "Add to profile"
                            : "Use this photo"
                }
                loading={busy}
                disabled={
                  !mutable ||
                  (!body.trim() && !assets.length) ||
                  (needsMedia && !assets.length)
                }
                onPress={() => void publish()}
              />
            )}
          </View>
        )
      }
    >
      {post ? (
        <View style={styles.topBar}>
          <IconButton
            name="close"
            label="Go back"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/(tabs)")
            }
          />
          <Text accessibilityRole="header" style={[s.label, { fontSize: 18 }]}>
            {title}
          </Text>
          <Button
            compact
            title="Post"
            disabled={!mutable || (!body.trim() && !assets.length)}
            onPress={() => void publish()}
          />
        </View>
      ) : (
        <Header back title={title} />
      )}
      {post ? (
        <View style={styles.byline}>
          {st.data && <Avatar person={st.data.me} size={46} />}
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={1} style={[s.label, { fontSize: 17 }]}>
              {st.data?.me.name}
            </Text>
            <View style={[s.row, { gap: 5 }]}>
              <Icon name="lock-closed-outline" size={14} color={C.muted} />
              <Text style={s.small}>Matches only</Text>
            </View>
          </View>
        </View>
      ) : adjustingPhoto ? null : (
        <View style={[s.row, styles.audience]}>
          {st.data && <Avatar person={st.data.me} size={36} />}
          <Icon
            name={
              kind === "avatar" || kind === "gallery"
                ? "person-outline"
                : "lock-closed-outline"
            }
            size={14}
            color={C.muted}
          />
          <Text style={[s.small, { flex: 1 }]}>
            {kind === "post"
              ? "Your everyday, shared with your current matches."
              : kind === "snap"
                ? "View once · unopened for 24 hours. Screenshots are possible."
                : kind === "story"
                  ? "24 hours, just for your current matches."
                  : kind === "message"
                    ? "Just for this conversation."
                    : "A little more of you, on your profile."}
          </Text>
        </View>
      )}
      {kind !== "avatar" && kind !== "gallery" && (
        <View style={{ marginBottom: post ? 4 : 16 }}>
          {!post && (
            <Text style={[s.small, { marginBottom: 8 }]}>
              {assets.length ? "A little caption" : "Or share a thought"}
            </Text>
          )}
          <TextInput
            accessibilityLabel={
              kind === "snap" ? "A little caption" : "What’s on your mind?"
            }
            value={body}
            onChangeText={(value) => {
              setBody(value.slice(0, captionLimit));
              updateDraft();
            }}
            placeholder={
              post
                ? assets.length
                  ? "Write a caption…"
                  : "What’s on your mind?"
                : "What made you smile today?"
            }
            placeholderTextColor={C.muted}
            multiline
            editable={mutable}
            style={post ? styles.thought : styles.caption}
          />
          {body.length > captionLimit - 100 && (
            <Text style={[s.small, { textAlign: "right" }]}>
              {body.length}/{captionLimit}
            </Text>
          )}
        </View>
      )}
      {post && (
        <>
          <View style={styles.toolbar}>
            <IconButton
              name="images-outline"
              label={assets.length ? "Add photos" : "Choose photos"}
              size={24}
              disabled={
                !mutable || asset?.type === "video" || assets.length >= limit
              }
              onPress={() => void pick("photos")}
            />
            {!assets.length && (
              <IconButton
                name="videocam-outline"
                size={25}
                label="Choose a short video"
                disabled={!mutable}
                onPress={() => void pick("video")}
              />
            )}
            <NearbyChooser
              pin
              disabled={!mutable}
              area={nearbyArea}
              change={(area) => {
                setNearbyArea(area);
                updateDraft();
              }}
              addPlace={(place) => {
                const next =
                  (body.trim() ? body.trimEnd() + "\n" : "") + "☕ " + place;
                if (next.length > captionLimit) {
                  st.toast("Shorten your caption to add a place.");
                  return false;
                }
                setBody(next);
                updateDraft();
                return true;
              }}
            />
            <View style={{ flex: 1 }} />
            {assets.length > 0 && asset?.type !== "video" && (
              <Text style={s.small}>
                {assets.length} / {limit}
              </Text>
            )}
          </View>
          {!!nearbyArea && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Turn off nearby"
              disabled={!mutable}
              onPress={() => {
                setNearbyArea(null);
                updateDraft();
              }}
              style={styles.location}
            >
              <Icon name="location" size={17} color={C.brandTextOnTint} />
              <Text
                style={[s.small, { color: C.brandTextOnTint, flexShrink: 1 }]}
              >
                {nearbyArea} · 2 hours
              </Text>
              <Icon name="close" size={17} color={C.brandTextOnTint} />
            </Pressable>
          )}
        </>
      )}
      {(viewfinder || (asset && editing)) && (
        <Modal
          visible
          animationType={viewfinder ? "slide" : "none"}
          onRequestClose={() => {
            setEditing(false);
            setViewfinder(false);
          }}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: "#100e13" }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={{
                flex: 1,
                width: "100%",
                maxWidth: 600,
                alignSelf: "center",
              }}
            >
              {viewfinder ? (
                <>
                  <View style={[s.row, { padding: 8 }]}>
                    <IconButton
                      label="Close story camera"
                      variant="soft"
                      name="close"
                      onPress={() => setViewfinder(false)}
                    />
                    <Text
                      style={[
                        s.label,
                        {
                          color: "white",
                          flex: 1,
                          textAlign: "center",
                          marginRight: 44,
                        },
                      ]}
                    >
                      Your story
                    </Text>
                  </View>
                  <ChatCamera
                    onAsset={capture}
                    gallery={() => {
                      setViewfinder(false);
                      void pick("photos");
                    }}
                  />
                  <Text
                    style={[
                      s.small,
                      { color: "#f7eeee", textAlign: "center", padding: 12 },
                    ]}
                  >
                    Tap for a photo · Hold for video
                  </Text>
                </>
              ) : (
                asset && (
                  <PhotoEditor
                    asset={asset}
                    initialTool="Filters"
                    cancel={() => setEditing(false)}
                    done={(photo) => {
                      setAssets((items) =>
                        items.map((a, i) => (i === selected ? photo : a)),
                      );
                      setEditing(false);
                      updateDraft();
                    }}
                  />
                )
              )}
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
      )}
      {adjustingPhoto ? (
        <ProfilePhotoCropper
          key={asset.uri}
          photo={asset}
          avatar={kind === "avatar"}
          cropRef={cropRef}
          disabled={!mutable}
          onGesture={setFraming}
          remove={() => {
            setFraming(false);
            setAssets([]);
            updateDraft();
          }}
        />
      ) : asset ? (
        <>
          <View
            style={[
              styles.preview,
              post &&
              asset.type !== "video" &&
              asset.width > 0 &&
              asset.height > 0
                ? {
                    width: "100%",
                    aspectRatio: momentPhotoRatio(asset.width, asset.height),
                    maxHeight: maxMomentPhotoHeight,
                  }
                : null,
            ]}
          >
            {asset.type === "video" ? (
              <LocalVideo uri={asset.uri} />
            ) : (
              <Image
                source={{ uri: asset.uri }}
                style={
                  post && asset.width > 0 && asset.height > 0
                    ? StyleSheet.absoluteFill
                    : styles.photo
                }
                resizeMode="contain"
              />
            )}
            <View style={styles.remove}>
              <IconButton
                name="close"
                label={`Remove ${asset.type === "video" ? "video" : "photo"}`}
                variant="soft"
                disabled={!mutable}
                onPress={() => {
                  setAssets((items) => items.filter((_, i) => i !== selected));
                  setSelected(0);
                  updateDraft();
                }}
              />
            </View>
            {assets.length > 1 && (
              <Text style={styles.badge}>
                {selected + 1} / {assets.length}
              </Text>
            )}
          </View>
          {assets.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 12 }}
            >
              <View style={[s.row, { gap: 10 }]}>
                {assets.map((item, i) => (
                  <Pressable
                    key={item.uri}
                    accessibilityRole="button"
                    accessibilityLabel={`Preview photo ${i + 1}`}
                    accessibilityState={{ selected: i === selected }}
                    onPress={() => setSelected(i)}
                    style={[
                      styles.thumb,
                      i === selected && { borderColor: C.primary },
                    ]}
                  >
                    <Image
                      source={{ uri: item.uri }}
                      style={{ width: 56, height: 64 }}
                    />
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          )}
          <View
            style={[
              s.row,
              { justifyContent: "space-between", marginVertical: 10 },
            ]}
          >
            {(post || story) && asset.type !== "video" ? (
              <View style={s.row}>
                <IconButton
                  name="color-wand-outline"
                  label="Edit photo"
                  disabled={!mutable}
                  onPress={() => setEditing(true)}
                />
                <IconButton
                  name="crop-outline"
                  label="Crop square"
                  disabled={!mutable}
                  onPress={() => void crop()}
                />
              </View>
            ) : (
              asset.type !== "video" && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Crop square"
                  disabled={!mutable}
                  onPress={() => void crop()}
                  style={styles.textAction}
                >
                  <Icon name="crop-outline" size={18} />
                  <Text style={s.link}>Crop square</Text>
                </Pressable>
              )
            )}
            {assets.length > 1 && (
              <View style={s.row}>
                <IconButton
                  name="arrow-back"
                  label="Move photo earlier"
                  disabled={!mutable || selected === 0}
                  onPress={() => move(-1)}
                />
                <IconButton
                  name="arrow-forward"
                  label="Move photo later"
                  disabled={!mutable || selected === assets.length - 1}
                  onPress={() => move(1)}
                />
              </View>
            )}
          </View>
        </>
      ) : (
        !post &&
        !story && (
          <View style={styles.chooser}>
            <View style={s.row}>
              <Icon name="images-outline" size={26} color={C.brandTextOnTint} />
              <Text style={[s.label, { flex: 1 }]}>
                {profile
                  ? "Choose a profile photo"
                  : needsMedia
                    ? "Choose a moment"
                    : "Add to your moment"}
              </Text>
            </View>
            <Button
              title="Choose a photo"
              secondary
              icon="images-outline"
              disabled={!mutable}
              onPress={() => void pick("photos")}
            />
            {kind !== "avatar" && (
              <Button
                title="Choose a short video"
                secondary
                icon="videocam-outline"
                disabled={!mutable}
                onPress={() => void pick("video")}
              />
            )}
          </View>
        )
      )}
      {!!cameraHint && kind === "snap" && (
        <Text style={[s.small, { marginTop: 12 }]}>{cameraHint}</Text>
      )}
      {story && (
        <View
          style={[
            s.row,
            { justifyContent: "space-evenly", marginVertical: 12 },
          ]}
        >
          <IconButton
            label="Choose a photo"
            name="images-outline"
            disabled={!mutable}
            onPress={() => void pick("photos")}
          />
          <IconButton
            label="Camera"
            variant="primary"
            name="camera-outline"
            disabled={!mutable}
            onPress={() => setViewfinder(true)}
          />
          <IconButton
            label="Choose a short video"
            name="videocam-outline"
            disabled={!mutable}
            onPress={() => void pick("video")}
          />
        </View>
      )}
      {kind === "snap" && (
        <View style={[s.row, { marginTop: 12 }]}>
          <View style={{ flex: 1 }}>
            <Button
              title="Camera"
              secondary
              icon="camera-outline"
              disabled={!mutable}
              onPress={() => void pick("camera")}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Record"
              secondary
              icon="videocam-outline"
              disabled={!mutable}
              onPress={() => void pick("record")}
            />
          </View>
        </View>
      )}
      <BottomSheet
        visible={discard}
        onClose={() => setDiscard(false)}
        title={busy ? "Leave while uploading?" : "Discard this draft?"}
      >
        <Text style={[s.body, { marginBottom: 18 }]}>
          {busy
            ? "Leaving stops the current upload. A post already sent may still appear in your feed."
            : "Your photos and caption haven’t been posted."}
        </Text>
        <Button title="Keep editing" onPress={() => setDiscard(false)} />
        <Button
          title="Discard and leave"
          secondary
          onPress={() => {
            controller.current?.abort();
            setDiscard(false);
            setLeaving(true);
          }}
        />
      </BottomSheet>
    </Page>
  );
}
function LocalVideo({ uri }: { uri: string }) {
  const styles = useStyles();

  const visible = useMediaVisible();
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  useEffect(() => {
    if (!visible) player.pause();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") player.pause();
    });
    return () => subscription.remove();
  }, [player, visible]);
  return (
    <VideoView
      player={player}
      style={styles.photo}
      nativeControls
      contentFit="contain"
      fullscreenOptions={{ enable: false }}
    />
  );
}
const useStyles = themedStyles(({ C, T }) =>
  StyleSheet.create({
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingBottom: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: C.line,
      marginBottom: 22,
    },
    byline: { flexDirection: "row", alignItems: "center", gap: 12 },
    thought: {
      fontSize: 16,
      lineHeight: 22,
      color: C.ink,
      textAlignVertical: "top",
      minHeight: 98,
      paddingHorizontal: 2,
      paddingTop: 18,
      paddingBottom: 8,
      outlineWidth: 0,
    },
    toolbar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: C.line,
      paddingVertical: 7,
      marginBottom: 6,
    },
    location: {
      alignSelf: "flex-start",
      minHeight: 44,
      paddingHorizontal: 13,
      marginBottom: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: C.blush,
      borderRadius: 24,
    },
    audience: {
      marginBottom: 24,
      padding: 16,
      backgroundColor: C.peach,
      borderRadius: 18,
    },
    chooser: {
      padding: 20,
      backgroundColor: C.blush,
      borderRadius: T.radius.card,
      gap: 12,
    },
    caption: {
      minHeight: 156,
      padding: 16,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.controlBorder,
      borderRadius: 18,
      textAlignVertical: "top",
      color: C.ink,
      fontSize: 16,
      lineHeight: 24,
    },
    preview: {
      position: "relative",
      backgroundColor: C.blush,
      borderRadius: T.radius.card,
      overflow: "hidden",
    },
    photo: { width: "100%", height: 310 },
    remove: { position: "absolute", right: 10, top: 10 },
    badge: {
      position: "absolute",
      left: 12,
      bottom: 12,
      backgroundColor: "#2C2529CC",
      color: C.white,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 16,
    },
    thumb: {
      borderWidth: 2,
      borderColor: "transparent",
      borderRadius: 10,
      overflow: "hidden",
    },
    textAction: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    progress: {
      height: 3,
      backgroundColor: C.blush,
      borderRadius: 2,
      overflow: "hidden",
    },
    progressFill: { height: 3, backgroundColor: C.primary },
  }),
);
