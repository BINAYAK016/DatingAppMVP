#!/usr/bin/env bash
# Install the Sangai-only authenticated beta TURN relay on the existing EC2 VM.
# AWS security-group rules must be managed separately by an authorized operator.
set -euo pipefail
umask 077
die() { echo "$*" >&2; exit 1; }
[[ $(id -un) == ubuntu ]] || die "Run as ubuntu."
command -v docker >/dev/null
command -v python3 >/dev/null
sudo -n true
exec 9>"$HOME/.sangai-turn.lock"
flock -n 9 || die "Another relay setup is running."
[[ ! -e "$HOME/.config/sangai/turn-beta" ]] || die "Relay configuration already exists; review it first."
[[ -z $(docker ps -a --filter 'name=^/sangai-turn$' --format '{{.Names}}') ]] || die "Relay container already exists."
wrapper=$(realpath -e "$HOME/sangai-compose")
config="$(dirname "$wrapper")/compose.private.json"
[[ -f $config && $wrapper == "$HOME"/.config/sangai/prod-ready-*/sangai-compose ]] || die "Unexpected Sangai configuration."
token=$(curl -fsS --max-time 5 -X PUT -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' http://169.254.169.254/latest/api/token)
private=$(curl -fsS --max-time 5 -H "X-aws-ec2-metadata-token: $token" http://169.254.169.254/latest/meta-data/local-ipv4)
public=$(curl -fsS --max-time 5 -H "X-aws-ec2-metadata-token: $token" http://169.254.169.254/latest/meta-data/public-ipv4)
getent ahostsv4 sangaidev.duckdns.org | awk '{print $1}' | grep -Fxq "$public" || die "DNS does not point to this VM."
[[ -z $(ss -H -lnut 'sport = :3478') ]] || die "Port 3478 is already in use."
image='coturn/coturn@sha256:71c3c990283385567f11794ee692e3a47b66fd9b0bb39e42afbe776e331dd888'
docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
dir="$HOME/.config/sangai/turn-beta"
mkdir -m 700 "$dir"
python3 - "$dir" "$private" "$public" <<'PY'
import ipaddress, pathlib, secrets, sys
d=pathlib.Path(sys.argv[1])
private,public=(str(ipaddress.IPv4Address(x)) for x in sys.argv[2:])
secret=secrets.token_hex(32)
config=[
 "listening-port=3478", "listening-ip="+private, "relay-ip="+private,
 "external-ip="+public+"/"+private, "realm=sangaidev.duckdns.org",
 "fingerprint", "use-auth-secret", "static-auth-secret="+secret,
 "min-port=49160", "max-port=49259", "total-quota=80", "relay-threads=1",
 "no-cli", "no-tls", "no-dtls", "no-multicast-peers",
 "no-loopback-peers", "no-tcp-relay", "log-file=stdout",
 "pidfile=/tmp/turnserver.pid", "userdb=/tmp/turn.db",
]
for network in ("0.0.0.0/8","10.0.0.0/8","100.64.0.0/10","127.0.0.0/8",
                "169.254.0.0/16","172.16.0.0/12","192.168.0.0/16",
                "192.0.0.0/24","198.18.0.0/15","224.0.0.0/4","240.0.0.0/4"):
 n=ipaddress.ip_network(network)
 config.append("denied-peer-ip="+str(n.network_address)+"-"+str(n.broadcast_address))
(d/"turnserver.conf").write_text("\n".join(config)+"\n")
(d/"secret").write_text(secret)
PY
sudo -n chown root:root "$dir/turnserver.conf"
created=false
changed=false
backup="$dir/compose.before.json"
cp "$config" "$backup"
rollback() {
  status=$?
  trap - EXIT
  if [[ $status != 0 ]]; then
    if [[ $changed == true ]]; then
      cp "$backup" "$config"
      "$wrapper" up -d --force-recreate --no-deps --no-build --pull never --wait --wait-timeout 120 api >/dev/null || echo "API rollback needs attention." >&2
    fi
    if [[ $created == true ]]; then docker rm -f sangai-turn >/dev/null || true; fi
    echo "Relay setup failed. Private configuration retained for review at $dir." >&2
  fi
  exit "$status"
}
trap rollback EXIT
docker run -d --name sangai-turn --network host --restart unless-stopped --pids-limit 96 \
  --read-only --tmpfs /tmp:rw,nosuid,noexec,size=16m --cap-drop ALL --cap-add NET_BIND_SERVICE \
  --security-opt no-new-privileges --user 0:0 --memory 256m --cpus 0.5 \
  --mount "type=bind,src=$dir/turnserver.conf,dst=/run/sangai-turn.conf,readonly" \
  --entrypoint /bin/sh "$image" -c 'test -r /run/sangai-turn.conf && exec turnserver -c /run/sangai-turn.conf' >/dev/null
created=true
for i in {1..15}; do
  [[ -n $(ss -H -lnut 'sport = :3478') ]] && break
  sleep 1
done
[[ $(docker inspect sangai-turn --format '{{.State.Running}}') == true ]] || die "Relay did not start."
if docker logs sangai-turn 2>&1 | grep -q 'Cannot find config file'; then die "Relay configuration was not loaded."; fi
[[ -n $(ss -H -lnut 'sport = :3478') ]] || die "Relay listener is not ready."
python3 - "$config" "$dir/secret" <<'PY'
import json, os, pathlib, sys
p=pathlib.Path(sys.argv[1]); data=json.loads(p.read_text())
env=data["services"]["api"]["environment"]
if env.get("CALLS_TURN_SECRET") or env.get("CALLS_TURN_URLS"):
 raise SystemExit("Existing TURN settings found; stopping.")
env["CALLS_TURN_URLS"]="turn:sangaidev.duckdns.org:3478?transport=udp,turn:sangaidev.duckdns.org:3478?transport=tcp"
env["CALLS_TURN_SECRET"]=pathlib.Path(sys.argv[2]).read_text().strip()
tmp=p.with_suffix(".turn.tmp")
tmp.write_text(json.dumps(data,indent=2)+"\n")
os.chmod(tmp,0o600); os.replace(tmp,p)
PY
changed=true
"$wrapper" up -d --force-recreate --no-deps --no-build --pull never --wait --wait-timeout 120 api
docker exec sangai-beta-api-1 node -e 'if(!process.env.CALLS_TURN_URLS || !process.env.CALLS_TURN_SECRET) process.exit(1)'
curl -fsS http://127.0.0.1:4100/ready >/dev/null
trap - EXIT
echo "Sangai TURN relay and API configuration are active."
echo "AWS must allow TCP/UDP 3478 and UDP 49160-49259 to this instance."
