# Calls beta

Matched users can start voice or video calls from chat. Incoming calls appear
on any signed-in screen while the app is in the foreground. The recipient
accepts before either client enables its microphone or camera. Calls support
mute, camera toggle and hang-up.

Call history is available from Chat. It records incoming, outgoing, missed,
declined, canceled and completed calls for participants only. Unanswered calls
expire after 45 seconds. History survives API restarts; media is never recorded.
Native push, when configured, sends a generic call update. Opening the app is
required to answer. This beta does not provide operating-system call ringing
or guaranteed background delivery.

Free accounts receive 300 seconds per UTC day, shared across incoming and
outgoing voice and video calls. Time starts on acceptance. Plus and Premium
have no plan time limit. If either participant is free, their remaining
allowance limits the call. The server enforces the limit and resets it at
midnight UTC. Subscription access follows the existing billing entitlement.

Signaling is in memory and requires one API replica. A restart ends active
calls; disconnected participants time out after 30 seconds. Match and block
checks apply to signaling and history.

Web calls require HTTPS or localhost. The default STUN server is Google Public
STUN, which receives network address information to establish connections.
Set `CALLS_STUN_URL` to use another STUN server. For restrictive networks,
configure `CALLS_TURN_URLS` and `CALLS_TURN_SECRET` with a TURN service and
open its listener and relay ports. The API issues short-lived credentials.
Keep secrets in private server configuration. Set `CALLS_ENABLED=false` to
disable new calls. Native builds require a custom build with WebRTC.

## EC2 beta relay

`ops/setup-sangai-turn.sh` installs a separate authenticated Coturn container
and adds short-lived TURN credentials to the existing private API configuration.
Run it once as the Ubuntu operator on the Sangai VM. It checks the instance IP
and DNS, retains a private rollback copy, and restarts only the Sangai API.
The instance security group must allow inbound TCP and UDP 3478 and UDP
49160–49259 for relay traffic. Configure these rules in AWS before testing
across networks. Relay traffic may incur EC2 data-transfer charges.

This beta uses TURN over UDP/TCP on 3478. TURN over TLS on 443 is not configured,
so networks that permit only HTTPS can still block calls. Use a dedicated
hostname and a valid certificate for a future TURN/TLS deployment.
