import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useConversationStore } from "../lib/store";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { CallVideo } from "./CallVideo";
import {
  callCandidate,
  callDescription,
  createCallPeer,
  getCallMedia,
  releaseCallAudio,
  streamFromTrack,
} from "../lib/callRtc";

export type Call = {
  id: string;
  peer: string;
  caller: string;
  mode: "voice" | "video";
  state: "ringing" | "active" | "declined" | "ended";
  deadline?: number | null;
  unavailable?: string;
  name?: string;
  seq: number;
  events?: { seq: number; type: "offer" | "answer" | "ice"; value: any }[];
  iceServers?: any[];
};

// Incoming calls are hosted above navigation. Media starts only after acceptance.
export function CallControls({
  initialCall,
  onDone,
}: {
  initialCall: Call;
  onDone?: () => void;
}) {
  const st = useConversationStore();
  const insets = useSafeAreaInsets();
  const request = st.request,
    toast = st.toast,
    me = st.data?.me.id;
  const [call, setCall] = useState<Call | null>(initialCall);
  const [busy, setBusy] = useState(false),
    [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true),
    [connected, setConnected] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [local, setLocal] = useState<any>(null),
    [remote, setRemote] = useState<any>(null);
  const current = useRef<Call | null>(null),
    media = useRef<any>(null);
  useEffect(() => {
    current.current = call;
  }, [call]);
  const action = useCallback(
    async (id: string, action: "accept" | "decline" | "end") =>
      request<Call>("/calls/" + id, { action }),
    [request],
  );
  const close = useCallback(
    (notify = true) => {
      const c = current.current;
      if (notify && c) void action(c.id, "end").catch(() => {});
      current.current = null;
      setCall(null);
      setBusy(false);
      setMuted(false);
      setCamera(true);
      setConnected(false);
      setMinimized(false);
      setLocal(null);
      setRemote(null);
      onDone?.();
    },
    [action, onDone],
  );

  useEffect(
    () => () => {
      const c = current.current;
      if (c) void action(c.id, "end").catch(() => {});
    },
    [action],
  );

  const respond = async (accept: boolean) => {
    if (!call || busy) return;
    setBusy(true);
    try {
      const next = await action(call.id, accept ? "accept" : "decline");
      if (next.unavailable) {
        st.toast(next.unavailable);
        close(false);
      } else if (accept) setCall({ ...next, name: call.name });
      else close(false);
    } catch (e: any) {
      st.toast(e.message);
      close(false);
    } finally {
      setBusy(false);
    }
  };

  // One peer connection per accepted call. ICE is buffered until the remote
  // description is set, including candidates that arrive before the offer.
  useEffect(() => {
    if (!call || call.state !== "active") return;
    const id = call.id,
      caller = call.caller === me,
      video = call.mode === "video";
    let live = true,
      pc: any,
      stream: any,
      timer: ReturnType<typeof setTimeout>;
    let after = 0,
      remoteSet = false;
    const pending: any[] = [];
    let fallbackStream: any;
    let connectionTimer: ReturnType<typeof setTimeout> | undefined;
    const signal = (type: string, value: any) =>
      request("/calls/" + id, { action: "signal", type, value });
    const fail = (message: string) => {
      if (!live) return;
      toast(message);
      close();
    };
    const receive = async (e: NonNullable<Call["events"]>[number]) => {
      if (e.type === "ice") {
        if (!remoteSet) pending.push(e.value);
        else await pc.addIceCandidate(callCandidate(e.value));
      } else {
        await pc.setRemoteDescription(callDescription(e.value));
        remoteSet = true;
        for (const candidate of pending.splice(0))
          await pc.addIceCandidate(callCandidate(candidate));
        if (e.type === "offer" && !caller) {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await signal("answer", { type: answer.type, sdp: answer.sdp });
        }
      }
    };
    const poll = async () => {
      if (!live) return;
      try {
        const next = await request<Call>("/calls/" + id + "?after=" + after);
        if (!live) return;
        if (next.state === "ended" || next.state === "declined") {
          if (next.deadline && Date.now() >= next.deadline)
            toast("Free call allowance used for today.");
          close(false);
          return;
        }
        if (!pc && next.state === "active") {
          stream = await getCallMedia(video);
          if (!live) {
            stream.getTracks().forEach((t: any) => t.stop());
            void releaseCallAudio().catch(() => {});
            return;
          }
          media.current = stream;
          setLocal(stream);
          pc = createCallPeer(next.iceServers || []);
          stream.getTracks().forEach((t: any) => pc.addTrack(t, stream));
          pc.onicecandidate = (event: any) => {
            if (!event.candidate || !live) return;
            const candidate = event.candidate.toJSON?.() || event.candidate;
            void (async () => {
              for (let attempt = 0; attempt < 3 && live; attempt++) {
                try {
                  await signal("ice", candidate);
                  return;
                } catch {
                  if (attempt < 2)
                    await new Promise<void>((resolve) =>
                      setTimeout(resolve, 400 * (attempt + 1)),
                    );
                }
              }
              if (live)
                fail(
                  "Could not exchange call connection data. Please try again.",
                );
            })();
          };
          pc.ontrack = (event: any) => {
            if (!live) return;
            if (event.streams?.[0]) setRemote(event.streams[0]);
            else if (event.track) {
              if (!fallbackStream)
                fallbackStream = streamFromTrack(event.track);
              else fallbackStream.addTrack(event.track);
              setRemote(fallbackStream);
            }
          };
          const updateConnection = () => {
            if (!live) return;
            if (
              pc.connectionState === "connected" ||
              ["connected", "completed"].includes(pc.iceConnectionState)
            ) {
              clearTimeout(connectionTimer);
              setConnected(true);
            }
            if (
              pc.connectionState === "failed" ||
              pc.iceConnectionState === "failed"
            )
              fail(
                "Could not connect the call. Check your network and try again.",
              );
          };
          pc.onconnectionstatechange = updateConnection;
          pc.oniceconnectionstatechange = updateConnection;
          connectionTimer = setTimeout(
            () =>
              fail(
                "Media connection timed out. Check your network and try again.",
              ),
            25000,
          );
          if (caller) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await signal("offer", { type: offer.type, sdp: offer.sdp });
          }
        }
        if (pc) {
          for (const event of next.events || []) await receive(event);
          after = next.seq;
        }
      } catch (e: any) {
        fail(e.message || "Unable to connect the call.");
        return;
      }
      if (live) timer = setTimeout(poll, 900);
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
      clearTimeout(connectionTimer);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      }
      stream?.getTracks().forEach((t: any) => t.stop());
      void releaseCallAudio().catch(() => {});
      media.current = null;
    };
  }, [call, me, request, close, toast]);

  // Ringing callers also poll for acceptance, decline or expiry.
  useEffect(() => {
    if (!call || call.state !== "ringing") return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await request<Call>("/calls/" + call.id);
        if (!live) return;
        if (next.state === "ended" || next.state === "declined") {
          close(false);
          return;
        }
        if (next.state === "active") {
          setCall({ ...next, name: call.name });
          return;
        }
      } catch {
        if (live) {
          toast("Call ended or expired.");
          close(false);
        }
        return;
      }
      if (live) timer = setTimeout(poll, 1000);
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [call, request, close, toast]);

  const toggleMute = () => {
    media.current?.getAudioTracks().forEach((t: any) => {
      t.enabled = muted;
    });
    setMuted(!muted);
  };
  const toggleCamera = () => {
    media.current?.getVideoTracks().forEach((t: any) => {
      t.enabled = !camera;
    });
    setCamera(!camera);
  };
  const incoming = call?.state === "ringing" && call.caller !== me;
  return (
    <>
      {minimized && call && !incoming && (
        <View
          style={{
            position: "absolute",
            bottom: insets.bottom + 76,
            left: 18,
            right: 18,
            zIndex: 120,
            alignItems: "center",
          }}
        >
          <View
            style={{
              maxWidth: 420,
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "#322633",
              borderRadius: 24,
              padding: 10,
              gap: 10,
              elevation: 8,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Return to call"
              onPress={() => setMinimized(false)}
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 6,
              }}
            >
              <Icon
                name={call.mode === "video" ? "videocam" : "call"}
                color="#f4c9d7"
              />
              <Text style={{ color: "white", flex: 1, fontWeight: "600" }}>
                {call.name || "Match"} · {connected ? "In call" : "Calling"}
              </Text>
              <Icon name="chevron-up" color="white" size={18} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="End call"
              onPress={() => close()}
              style={{
                backgroundColor: "#c83d51",
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="call" color="white" size={20} />
            </Pressable>
          </View>
        </View>
      )}
      <Modal
        visible={!!call && !minimized}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => (incoming ? close() : setMinimized(true))}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#211e28" }}>
          {remote && call?.mode === "video" && (
            <View
              style={{ position: "absolute", inset: 0, overflow: "hidden" }}
            >
              <CallVideo stream={remote} />
            </View>
          )}
          <View
            style={{
              flex: 1,
              justifyContent: "space-between",
              paddingHorizontal: 22,
              paddingVertical: 20,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              {incoming ? (
                <Text
                  style={{
                    color: "#f4c9d7",
                    fontSize: 13,
                    fontWeight: "600",
                    letterSpacing: 1.2,
                  }}
                >
                  SANGAI CALLS
                </Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Minimize call"
                  onPress={() => setMinimized(true)}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: "#493f4c",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="chevron-down" color="white" />
                </Pressable>
              )}
              {call?.deadline && call.state === "active" ? (
                <CallCountdown deadline={call.deadline} />
              ) : null}
            </View>
            {(!remote || call?.mode === "voice") && (
              <View style={{ alignItems: "center", gap: 12 }}>
                <View
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: 48,
                    backgroundColor: "#493441",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      color: "#f4c9d7",
                      fontSize: 36,
                      fontWeight: "600",
                    }}
                  >
                    {(call?.name || "S").slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <Text
                  style={{
                    color: "white",
                    fontSize: 26,
                    fontWeight: "600",
                    textAlign: "center",
                  }}
                >
                  {call?.name || "Match"}
                </Text>
                <Text style={{ color: "#d5cbd2", fontSize: 15 }}>
                  {incoming
                    ? "Incoming " + call?.mode + " call"
                    : call?.state === "ringing"
                      ? "Calling…"
                      : connected
                        ? "Connected"
                        : "Connecting…"}
                </Text>
              </View>
            )}
            <View style={{ gap: 18, alignItems: "center" }}>
              {incoming ? (
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 44,
                  }}
                >
                  <CallButton
                    icon="call"
                    label="Decline"
                    tone="end"
                    disabled={busy}
                    onPress={() => void respond(false)}
                  />
                  <CallButton
                    icon={call?.mode === "video" ? "videocam" : "call"}
                    label="Accept"
                    tone="accept"
                    disabled={busy}
                    onPress={() => void respond(true)}
                  />
                </View>
              ) : (
                <>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "center",
                      gap: 22,
                    }}
                  >
                    <CallButton
                      icon={muted ? "mic-off" : "mic"}
                      label={muted ? "Unmute" : "Mute"}
                      selected={muted}
                      disabled={call?.state !== "active"}
                      onPress={toggleMute}
                    />
                    {call?.mode === "video" && (
                      <CallButton
                        icon={camera ? "videocam" : "videocam-off"}
                        label={camera ? "Camera off" : "Camera on"}
                        selected={!camera}
                        disabled={call.state !== "active"}
                        onPress={toggleCamera}
                      />
                    )}
                    <CallButton
                      icon="call"
                      label="End call"
                      tone="end"
                      onPress={() => close()}
                    />
                  </View>
                </>
              )}
            </View>
          </View>
          {local && call?.mode === "video" && camera && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 72,
                right: 18,
                width: 100,
                height: 140,
                overflow: "hidden",
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#ffffff60",
              }}
            >
              <CallVideo stream={local} muted />
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

function CallButton({
  icon,
  label,
  tone,
  selected,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  tone?: "end" | "accept";
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        alignItems: "center",
        gap: 7,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          width: 58,
          height: 58,
          borderRadius: 29,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor:
            tone === "end"
              ? "#c83d51"
              : tone === "accept"
                ? "#287c57"
                : selected
                  ? "#f4c9d7"
                  : "#493f4c",
        }}
      >
        <Icon
          name={icon}
          size={26}
          color={selected && !tone ? "#32232d" : "white"}
        />
      </View>
      <Text style={{ color: "#eee5eb", fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}

function CallCountdown({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <Text style={{ color: "#d5cbd2", fontSize: 13 }}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} left
    </Text>
  );
}
