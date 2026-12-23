# Premium calls beta

Voice and video calls are available from the call button in a matched chat.
Both participants must have that chat open during the beta. The recipient must
accept before either client starts its microphone or camera. Calls can be muted,
the camera can be switched off, and either participant can end the call.

The server permits Premium subscribers to initiate calls. When `DEMO_MODE=true`,
synthetic demo accounts can also initiate them unless `CALLS_BETA_DEMO=false`.
Ordinary free and Plus accounts cannot initiate calls. A recipient does not need
Premium to accept. Matching, suspension and blocks are rechecked during signaling.
Calls and signaling are held in memory and expire after an hour. Restarting the
API ends calls. This beta supports one API replica and does not record calls.

## Network configuration

Web calls require HTTPS or localhost. The default STUN server is Google Public
STUN, which receives network address information to help establish a connection.
Set `CALLS_STUN_URL` to use another STUN server. For reliable calls across
restrictive networks, configure a TURN service and set `CALLS_TURN_URLS` to a
comma-separated list of TURN URLs and `CALLS_TURN_SECRET` to its shared
authentication secret. The API issues short-lived credentials to participants.
Keep the secret in the private server configuration. Open the TURN service's
listener and relay ports in the relevant firewall and security group.

Set `CALLS_ENABLED=false` to disable new calls. Native builds require a custom
Expo development or release build containing react-native-webrtc. Test on two
devices or browsers with microphone and camera permissions, including a pair
on different networks. Browser autoplay and device permissions can affect audio.
