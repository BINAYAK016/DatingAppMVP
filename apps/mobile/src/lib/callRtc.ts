export async function getCallMedia(video: boolean): Promise<any> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia)
    throw new Error("Camera and microphone require HTTPS or localhost.");
  return navigator.mediaDevices.getUserMedia({ audio: true, video });
}
export function createCallPeer(iceServers: any[]): any {
  return new RTCPeerConnection({ iceServers });
}
export const callDescription = (value: any) => new RTCSessionDescription(value);
export const callCandidate = (value: any) => new RTCIceCandidate(value);
export const releaseCallAudio = async () => {};
export const streamFromTrack = (track: MediaStreamTrack) =>
  new MediaStream([track]);
