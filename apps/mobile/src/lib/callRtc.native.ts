import { PermissionsAndroid, Platform } from "react-native";
import {
  mediaDevices,
  RTCPeerConnection,
  RTCSessionDescription,
  RTCIceCandidate,
} from "react-native-webrtc";

export async function getCallMedia(video: boolean): Promise<any> {
  if (Platform.OS === "android") {
    const permissions = [
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      ...(video ? [PermissionsAndroid.PERMISSIONS.CAMERA] : []),
    ];
    const result = await PermissionsAndroid.requestMultiple(permissions);
    if (
      permissions.some((p) => result[p] !== PermissionsAndroid.RESULTS.GRANTED)
    )
      throw new Error(
        "Microphone and camera permission is required for this call.",
      );
  }
  return mediaDevices.getUserMedia({ audio: true, video });
}
export const createCallPeer = (iceServers: any[]): any =>
  new RTCPeerConnection({ iceServers });
export const callDescription = (value: any) => new RTCSessionDescription(value);
export const callCandidate = (value: any) => new RTCIceCandidate(value);
