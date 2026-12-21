# Installing and maintaining Dashboard for Megaladata Studio

The offline kit targets one running standard container installation of Megaladata Server and Studio. Minimum supported versions for Dashboard:

- Docker Engine 29.1.3 with Compose 2.40.3+ds1.
- Rootless Podman 5.6.2 with podman-compose 1.5.0. Run the commands as the owner of the standard Megaladata installation. Rootless UID/GID ranges, cgroup v2, a user crontab, and conmon with `--log-rotate` and `--log-max-files` are required (for example, conmon 2.2.1).

The server needs Bash, curl, and standard Linux utilities, including `tar` and `sha256sum`. The server check uses Node from the image.

## Unpacking and installation

Set `archive` to the absolute path of the received archive. Unpack it as the operator into a new private directory while preserving file modes. The `check-release.mjs` helper is shipped with mode 0644 so the unprivileged container user can read it. Continue only after every checksum succeeds.

```sh
unpack=$(mktemp -d)
tar -xpf "$archive" -C "$unpack" &&
  cd "$unpack/megaladata-dashboard" &&
  sha256sum -c SHA256SUMS
```

Replace `studio.example.org` with the Studio name that the server and workstations can reach. Repeat `--public-host` for each additional name. In normal mode the first name is used for the application address. The default application port 8101 must be reachable by the server and workstations. Set another port with `--app-host-port`. For HTTPS, server curl and the browser must trust the Studio and application-host certificates.

For strict mode, add `--strict --app-host-domain apps.example.net --app-host-cert /path/in/apache/cert.pem --app-host-key /path/in/apache/key.pem` to the `install` command. Use a separate registrable application domain. Certificate and key paths are inside the Apache container. Pair verification requires OpenSSL on the server. Strict mode requires a browser on Chromium 152 or newer.

Docker

```sh
sudo docker load -i image.tar &&
  sudo ./containers.sh install --engine docker --public-host studio.example.org
```

Rootless Podman

```sh
podman load -i image.tar &&
  ./containers.sh install --engine podman --public-host studio.example.org
```

The host state directory is available to the installation owner with mode `0700`. On the first and later installs, the `builds`, `jobs-in`, and `jobs-out` volumes receive mode `2770` and the inherited role group. Web reads only `builds`; builder reads `jobs-in` and writes `jobs-out`. If the first install is rejected by `httpd -t`, fix the cause and repeat `install` with the same parameters.

## Server check

After `install` or `start`, wait for HTTP 200 on `/dashboard/shell.js`. Set `studio_origin` to the actual HTTP or HTTPS scheme, one of the `--public-host` names, and the published Studio port if it is not the default. Use the address without `/app/`.

```sh
studio_origin=https://studio.example.org
curl --fail --silent --show-error --max-time 10 --output /dev/null \
  --write-out '%{http_code}\n' "$studio_origin/dashboard/shell.js"
```

After a 200 response, run `sudo ./containers.sh check --engine docker` for Docker or `./containers.sh check --engine podman` for rootless Podman. The command checks its own probe publication and cleanup. At the end it asks for a separate access check from a workstation.

Studio creates snapshots from an allowed `Origin`. Apache forwards the connection address to Dashboard, and web checks the proxy address against the installed Studio container name on the internal network. The limit is ten snapshots per minute for the address Apache sees. Workstations that Apache sees under one address share that limit.

## Client check

On the workstation, prepare sources of the same version, put Bun on `PATH`, and install runtime and Playwright dependencies from `packages/megaladata-runtime/client` with `npm ci --ignore-scripts`. Set `MEGA_AI_AGENT_TEST_NODE` to the pinned Node 24.19.0 path and `PLAYWRIGHT_BROWSERS_PATH` to the browser directory with Chromium revision 1246. These tools and `check-studio.mjs` belong to workstation preparation; the server kit contains only its own check tools.

Under a test account, open a small separate copy of the package. Run the node with the standard Studio command, confirm that the first table output contains rows, and save the package. Confirm that this copy of the node has a ready publication that shows every live row of the first output in `tbody` without transformations. The check closes the package in Studio, so save all changes before running it.

Point to a private JSON file with mode 0600 outside Git. JSON fields are `url` (for example, `https://studio.example.org/app/`), `username`, `password` or `secrets.password`, `packagePath`, `unit`, and `nodeName`. Command from `packages/dashboard`:

```sh
export DASHBOARD_STUDIO_CONFIG="$HOME/private/studio.json"
"$MEGA_AI_AGENT_TEST_NODE" deploy/check-studio.mjs 7.4.2
```

The check compares Dashboard rows with the node output, closes the package, and signs out of Studio.

## Logs, stop, and start

Before stop or update, ask users to close Dashboard in the browser. Save the `web`, `publisher`, and `builder` role logs to a private directory. Stop removes the containers together with their logs.

In Docker each role keeps up to three 10 MiB files. The command exports the available `web` role log. Repeat it for the other roles. In the example, `log_dir` is a prepared private directory.

```sh
sudo docker logs megaladata-dashboard-web > "$log_dir/web.log" 2>&1
sudo ./containers.sh stop --engine docker
sudo ./containers.sh start --engine docker
```

In Podman each role keeps an active file up to 10 MiB and two rotated copies. `podman logs` shows the current file. For the full available history, get the path with `podman inspect --format '{{.HostConfig.LogConfig.Path}}' megaladata-dashboard-web` and save the existing `.2`, `.1`, and active files. Repeat for the other roles.

```sh
./containers.sh stop --engine podman
./containers.sh start --engine podman
```

After start, wait until the services are ready and repeat the server and client checks. On failure, inspect the logs and Studio and application-host reachability from a workstation. If the server check did not confirm cleanup, keep the printed name of its own probe. Delete only that probe JSON and its empty directories if they remain after an interrupted run. Publisher clears build directories and the queue.

## Update and manual rollback

1. Keep the previous kit, installation parameters, logs, and a backup of `.mgp` packages and publication JSON in UserStorage. Record checksums of the packages and publications. Unpack the new archive into a separate directory and verify its checksums before stopping.
2. If `image.ref` changes, run `sudo ./containers.sh uninstall --engine docker` or `./containers.sh uninstall --engine podman` from the **old** kit. This removes Dashboard integration and build state. Publications stay in UserStorage, and the previous image is kept for rollback.
3. Load the image from the new kit and run `install` with the previous host, port, and mode parameters. Compatible saved publications are rebuilt. After readiness, compare `.mgp` and JSON checksums and repeat the server and client checks.
4. For rollback, export the candidate logs and run `uninstall` from its kit with the same command. Load and install the saved previous kit with the previous parameters, wait for publication rebuild, compare package and JSON checksums, and repeat both checks.
