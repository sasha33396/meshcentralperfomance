#!/usr/bin/env bash
# Run inside WSL Ubuntu. No config, certificate, network or database changes.
set -euo pipefail
umask 077
root=/opt/meshcentral
[[ -d "$root/data" && -d "$root/files" && -d "$root/web" ]]
[[ "$(docker inspect -f '{{.State.Running}}' meshcentral)" == true ]]
stamp=$(date -u +%Y%m%dT%H%M%SZ)
destination="$root/backup/pre-performance-$stamp"
sudo install -d -m 700 "$destination"
restart_needed=false
restore_running() {
    if [[ "$restart_needed" == true ]]; then docker start meshcentral >/dev/null; fi
}
trap restore_running EXIT
# Brief maintenance interruption is needed for a consistent embedded-database backup.
restart_needed=true
docker stop meshcentral >/dev/null
sudo tar --acls --xattrs -czpf "$destination/state.tar.gz" -C "$root" data files web
sudo chmod 600 "$destination/state.tar.gz"
sudo tar -tzf "$destination/state.tar.gz" >/dev/null
docker start meshcentral >/dev/null
restart_needed=false
printf 'Backup verified: %s/state.tar.gz\n' "$destination"
printf 'Compose configuration and external databases, if used, require a separate backup.\n'
