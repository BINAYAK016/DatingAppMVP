import React, { useState, useEffect, useRef } from "react";
import { Image, View, Text, Modal, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import type { ImagePickerAsset } from "expo-image-picker";
import { apiHeaders } from "../lib/auth";
import { releasePickedMedia } from "../lib/media";
import { useStore } from "../lib/store";
import { useTheme } from "../theme";
import { Page, Header, Button, BottomSheet, Icon } from "../components/ui";
import { ChatCamera } from "../components/ChatCamera";
export default function Selfie() {
  const token = useStore().token;
  const { postId } = useLocalSearchParams<{ postId?: string }>();
  return (
    <SelfieContent
      key={(token || "signed-out") + ":" + (postId || "profile")}
    />
  );
}
function SelfieContent() {
  const { C, s } = useTheme(),
    st = useStore();
  const { postId } = useLocalSearchParams<{ postId?: string }>();
  const [camera, setCamera] = useState(false),
    [asset, setAsset] = useState<ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false),
    [reviews, setReviews] = useState<any[]>([]),
    [result, setResult] = useState("");
  const pending = useRef(false);
  const [submitError, setSubmitError] = useState("");
  const load = () =>
    st
      .request<any[]>("/selfie")
      .then(setReviews)
      .catch((e: any) => st.toast(e.message));
  useEffect(() => {
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      if (asset) releasePickedMedia(asset);
    },
    [asset],
  );
  const submit = async () => {
    if (!asset || pending.current) return;
    pending.current = true;
    setSubmitError("");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("consent", "true");
      if (postId) form.append("postId", postId);
      if (Platform.OS === "web")
        form.append(
          "file",
          asset.file || (await (await fetch(asset.uri)).blob()),
          "selfie.jpg",
        );
      else
        form.append("file", {
          uri: asset.uri,
          name: "selfie.jpg",
          type: "image/jpeg",
        } as any);
      const response = await fetch(st.url + "/v1/selfie", {
        method: "POST",
        headers: apiHeaders(st.token!),
        body: form,
        credentials: "include",
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message);
      setResult(data.message);
      setAsset(null);
      await load();
      await st.refresh();
    } catch (e: any) {
      setSubmitError(
        e.message || "Verification could not be submitted. Try again.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <Page>
      <Header
        back
        title={postId ? "Verify Moment photos" : "Selfie verification"}
      />
      <View
        style={{
          padding: 24,
          backgroundColor: C.blush,
          borderRadius: 24,
          marginVertical: 22,
          gap: 12,
        }}
      >
        <Icon
          name="shield-checkmark-outline"
          size={34}
          color={C.brandTextOnTint}
        />
        <Text style={s.h2}>A little more confidence.</Text>
        <Text style={s.body}>
          {postId
            ? "Compare a live selfie with every photo in this Moment."
            : "Compare a live selfie with your current profile photo."}
        </Text>
        <Text style={s.small}>
          Take a fresh selfie with one face visible. Remove sunglasses and use
          good light. A photo comparison does not confirm legal identity, age or
          liveness.
        </Text>
      </View>
      <Text style={[s.body, { marginBottom: 18 }]}>
        Your selfie stays private. With your consent, it and the selected photos
        are sent to AWS Rekognition for comparison. Authorized safety reviewers
        may review them. Verification copies are deleted from active storage
        within 7 days. You can withdraw sooner.
      </Text>
      {!postId && !st.data?.me.avatar_id && (
        <Button
          title="Add a profile photo first"
          secondary
          onPress={() => router.push("/compose?kind=avatar")}
        />
      )}
      <Button
        disabled={!postId && !st.data?.me.avatar_id}
        title="Take a verification selfie"
        icon="camera-outline"
        onPress={() => setCamera(true)}
      />
      {!!result && (
        <Text
          accessibilityRole="alert"
          style={[s.body, { marginVertical: 18 }]}
        >
          {result}
        </Text>
      )}
      <Text style={[s.h2, { marginTop: 28, marginBottom: 16 }]}>
        Your reviews
      </Text>
      {reviews
        .filter((r) => (postId ? r.post_id === postId : !r.post_id))
        .map((r) => (
          <View
            key={r.id}
            style={{
              padding: 18,
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 18,
              gap: 8,
              marginBottom: 12,
            }}
          >
            <Text style={s.label}>
              {r.state === "approved"
                ? "Photos compared"
                : r.state === "pending"
                  ? "Awaiting review"
                  : r.state === "withdrawn"
                    ? "Withdrawn"
                    : "Please try again"}
            </Text>
            <Text style={s.small}>{r.reason || "Your selfie is private."}</Text>
            {r.state === "rejected" && (
              <Button
                title="Request human review"
                secondary
                onPress={() =>
                  void st
                    .request("/selfie/" + r.id + "/review", {})
                    .then(load)
                    .catch((e: any) => st.toast(e.message))
                }
              />
            )}
            {r.state !== "withdrawn" && (
              <Button
                title="Withdraw & delete selfie"
                secondary
                onPress={() =>
                  void st
                    .request("/selfie/" + r.id, {}, "DELETE")
                    .then(() => {
                      void load();
                      void st.refresh();
                    })
                    .catch((e: any) => st.toast(e.message))
                }
              />
            )}
          </View>
        ))}
      <Modal
        visible={camera}
        animationType="slide"
        onRequestClose={() => setCamera(false)}
      >
        <SafeAreaView
          style={{ flex: 1, backgroundColor: "#141116", padding: 16, gap: 12 }}
        >
          <Button
            title="Cancel selfie"
            secondary
            onPress={() => setCamera(false)}
          />
          <ChatCamera
            selfieOnly
            gallery={() => {}}
            onAsset={(photo) => {
              setSubmitError("");
              setAsset(photo);
              setCamera(false);
            }}
          />
        </SafeAreaView>
      </Modal>
      <BottomSheet
        visible={!!asset}
        onClose={() => {
          if (!busy) setAsset(null);
        }}
        title="Only for your safety"
      >
        <Text style={[s.h2, { marginBottom: 12 }]}>
          This image won’t be used in the app.
        </Text>
        <Text style={[s.body, { marginBottom: 16 }]}>
          It is for safety and verification purposes only. It won’t appear on
          your profile, in Moments or in chat.
        </Text>
        {asset && (
          <Image
            source={{ uri: asset.uri }}
            style={{
              width: "100%",
              height: 210,
              borderRadius: 18,
              marginBottom: 16,
            }}
            resizeMode="contain"
          />
        )}
        <Text style={[s.small, { marginBottom: 16 }]}>
          By choosing “Agree & verify”, you consent to AWS Rekognition comparing
          this selfie with your selected photos and authorized staff reviewing
          the evidence. Active verification copies are kept for up to 7 days.
          Face comparison can make mistakes. You may request human review.
        </Text>
        {!!submitError && (
          <Text
            accessibilityRole="alert"
            style={[s.body, s.danger, { marginBottom: 16 }]}
          >
            {submitError}
          </Text>
        )}
        <Button
          title={busy ? "Checking photos…" : "Agree & verify"}
          loading={busy}
          disabled={busy}
          onPress={() => void submit()}
        />
        <Button
          title="Retake selfie"
          secondary
          disabled={busy}
          onPress={() => {
            setAsset(null);
            setCamera(true);
          }}
        />
      </BottomSheet>
    </Page>
  );
}
