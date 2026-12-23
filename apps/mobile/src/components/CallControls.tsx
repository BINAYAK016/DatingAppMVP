import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useConversationStore } from "../lib/store";
import { useTheme } from "../theme";
import { BottomSheet, Button, Icon, IconButton } from "./ui";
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
  peer,
  incomingCall,
  onDone,
}: {
  peer: string;
  incomingCall?: Call | null;
  onDone?: () => void;
}) {
  const st = useConversationStore(),
    { s } = useTheme();
  const request = st.request,
    toast = st.toast,
    me = st.data?.me.id;
  const [menu, setMenu] = useState(false),
    [call, setCall] = useState<Call | null>(incomingCall ?? null);
  const [busy, setBusy] = useState(false),
    [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true),
    [connected, setConnected] = useState(false);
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
      setMenu(false);
      setBusy(false);
      setMuted(false);
      setCamera(true);
      setConnected(false);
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

  const begin = async (mode: "voice" | "video") => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await request<Call>("/calls", { peer, mode });
      setMenu(false);
      setCall(next);
    } catch (e: any) {
      st.toast(e.message || "Could not start the call.");
    } finally {
      setBusy(false);
    }
  };
  const respond = async (accept: boolean) => {
    if (!call || busy) return;
    setBusy(true);
    try {
      const next = await action(call.id, accept ? "accept" : "decline");
      if (next.unavailable) {
        st.toast(next.unavailable);
        close(false);
      } else if (accept) setCall(next);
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
          setCall(next);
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
      {!incomingCall && (
        <IconButton
          name="call-outline"
          label="Voice and video calls"
          onPress={() => setMenu(true)}
        />
      )}
      <BottomSheet
        visible={menu}
        title="Call together"
        onClose={() => setMenu(false)}
      >
        <Text style={[s.body, { marginBottom: 12 }]}>Premium calls · Beta</Text>
        <Text style={[s.small, { marginBottom: 16 }]}>
          Both of you need to have this chat open for beta calls.
        </Text>
        <Button
          title="Voice call"
          disabled={busy}
          onPress={() => void begin("voice")}
        />
        <View style={{ height: 10 }} />
        <Button
          title="Video call"
          disabled={busy}
          secondary
          onPress={() => void begin("video")}
        />
      </BottomSheet>
      <Modal
        visible={!!call}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => close()}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#211e28",
            padding: 24,
            justifyContent: "center",
          }}
        >
          {remote && (
            <View
              style={{
                position: "absolute",
                top: 50,
                left: 12,
                right: 12,
                bottom: 150,
                overflow: "hidden",
                borderRadius: 18,
              }}
            >
              <CallVideo stream={remote} />
            </View>
          )}
          {!connected && call?.state === "active" && (
            <Text
              style={{
                position: "absolute",
                top: 54,
                left: 24,
                color: "white",
              }}
            >
              Connecting media…
            </Text>
          )}
          {local && call?.mode === "video" && camera && (
            <View
              style={{
                position: "absolute",
                top: 64,
                right: 24,
                width: 100,
                height: 140,
                overflow: "hidden",
                borderRadius: 16,
              }}
            >
              <CallVideo stream={local} muted />
            </View>
          )}
          {!remote && (
            <View style={{ alignItems: "center", gap: 12 }}>
              <Icon
                name={
                  call?.mode === "video" ? "videocam-outline" : "call-outline"
                }
                size={42}
                color="#f4c9d7"
              />
              <Text style={{ color: "white", fontSize: 24, fontWeight: "600" }}>
                {incoming
                  ? (call?.name || "Match") +
                    " · Incoming " +
                    call?.mode +
                    " call"
                  : call?.state === "ringing"
                    ? "Calling…"
                    : connected
                      ? "Connected"
                      : "Connecting…"}
              </Text>
              <Text style={{ color: "#d5cbd2" }}>Sangai Calls · Beta</Text>
            </View>
          )}
          <View
            style={{
              position: "absolute",
              bottom: 40,
              left: 24,
              right: 24,
              gap: 12,
            }}
          >
            {incoming ? (
              <>
                <Button
                  title="Accept call"
                  disabled={busy}
                  onPress={() => void respond(true)}
                />
                <Button
                  title="Decline"
                  secondary
                  disabled={busy}
                  onPress={() => void respond(false)}
                />
              </>
            ) : (
              <>
                {call?.state === "active" && (
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "center",
                      gap: 20,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={muted ? "Unmute" : "Mute"}
                      onPress={toggleMute}
                    >
                      <Icon
                        name={muted ? "mic-off-outline" : "mic-outline"}
                        size={28}
                        color="white"
                      />
                    </Pressable>
                    {call.mode === "video" && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          camera ? "Turn camera off" : "Turn camera on"
                        }
                        onPress={toggleCamera}
                      >
                        <Icon
                          name={
                            camera ? "videocam-outline" : "videocam-off-outline"
                          }
                          size={28}
                          color="white"
                        />
                      </Pressable>
                    )}
                  </View>
                )}
                <Button title="End call" onPress={() => close()} />
              </>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}
