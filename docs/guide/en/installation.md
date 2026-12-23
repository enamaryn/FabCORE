# Installing FabCore

This guide walks through a first installation of **FabCore Community**, then updates and backups. It is written for a workshop member comfortable with a Linux terminal, not necessarily a developer. *[Version française](../fr/installation.md).*

The interface is available in English (**Account and settings → Language**). Some detailed reference documents are only in French; they are linked as such.

## Before you start

FabCore runs on a server **on the workshop’s local network**: a mini PC, a home server or a Proxmox LXC container. It talks to machines **over the local network only**. No manufacturer cloud account is requested or used.

| Need | Recommended minimum |
| --- | --- |
| System | Recent Debian or Ubuntu, or any host with Docker Compose v2 |
| Resources | 1 vCPU, 512 MB RAM and 1 GB free for a small fleet; more when several cameras are open |
| Network | The server reaches the machines (private IPv4 addresses) and their local ports |
| Browser | Recent Chrome, Edge, Firefox or Safari, on desktop, tablet or phone |

One instance is **one workshop**. Depending on your machines, have their LAN access codes or API keys ready, and enable the machine’s **LAN mode** or **Developer mode** if required. The [compatibility matrix](../../COMPATIBILITY.md) (in French) shows what has been verified on real hardware.

## Choose an installation method

- **Debian or Ubuntu script**: the simplest, recommended for a Proxmox LXC. It installs Node.js 24 and FFmpeg and provides the `fabcore` administration command.
- **Docker Compose**: FabCore and PostgreSQL 16 in two containers, behind an HTTPS reverse proxy.

## Script installation (Debian, Ubuntu, LXC)

1. In a minimal Debian LXC, first install `curl` as root:

   ```bash
   apt-get update && apt-get install -y curl
   ```

2. Go to the folder that will contain `FabCORE/`, then run:

   ```bash
   installer=$(curl -fsSL https://raw.githubusercontent.com/enamaryn/FabCORE/main/scripts/install.sh) && bash -c "$installer"
   ```

   The script downloads the project, installs missing dependencies with `sudo` if needed, then starts FabCore in the terminal.

3. **Write down the activation token** shown in the terminal. It works once, for 15 minutes. If it expires, `fabcore setup-token rotate` prints a new one.

4. Open the interface:
   - on the server itself: <http://127.0.0.1:3000>;
   - from another computer, for a trial: an SSH tunnel, `ssh -N -L 3000:127.0.0.1:3000 user@SERVER_ADDRESS`, then <http://127.0.0.1:3000>;
   - for lasting use: publish FabCore over **HTTPS** behind a reverse proxy (Zoraxy, Caddy or Nginx) following the [reverse proxy guide](../../REVERSE-PROXY.md) (in French). HTTPS is required for Pocket ID and push notifications.

To run FabCore as a permanent systemd service under a dedicated account, see the [operations guide](../../../poc/README.md#installer-sur-un-serveur-ou-un-lxc-proxmox) (in French).

## Docker Compose installation

You need Git, OpenSSL, Docker Engine with Compose v2 and an HTTPS reverse proxy. Replace `https://fabcore.example.com` with your address.

```bash
git clone https://github.com/enamaryn/FabCORE.git
cd FabCORE
(
  set -eC
  umask 077
  {
    echo 'FABCORE_ORIGIN=https://fabcore.example.com'
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "FABCORE_DB_PASSWORD=$(openssl rand -hex 32)"
  } > .env
)
docker compose up -d --build --wait
docker compose exec fabcore node scripts/admin.mjs setup-token rotate
```

The `.env` file holds secrets: keep it private and back it up. Point the proxy to `http://127.0.0.1:3000` and keep the public host name. Details, volumes and updates: [Docker Compose guide](../../DOCKER.md) (in French).

## First-run setup wizard

Open FabCore: the wizard has eight steps.

1. **Activation**: paste the token from the terminal.
2. **Administrator**: create the local administrator account, with a password of at least 12 characters. Keep it safe: it is also the recovery account.
3. **Sign-in**: choose how the workshop signs in.
   - *Local*: FabCore accounts with a password, plus 2FA for accounts that enable it.
   - *Hybrid*: Pocket ID (OIDC) offered first, local accounts still possible.
   - *Pocket ID only*: no password-only sign-in at all. Set up Pocket ID and HTTPS first.
4. **Notifications** and 5. **SMTP**: optional, can be set later. Each test sends a real message.
6. **Discovery**: searches for machines on a local network of the server.
7. **Machines**: name and test each machine found, or add one by hand.
8. **Review**: FabCore reads back the saved configuration.

**Finish later** keeps the current step. The wizard stays available under **Account and settings → Setup wizard**.

Then secure your account: **Account and settings → Security · 2FA** enables two-factor authentication with a QR code and shows ten recovery codes to keep away from your phone.

## Add a machine

In **Machines → Add machine**:

- **Detect on the network** scans a local subnet (254 addresses at most) and pre-fills the type and address;
- **Manual entry** suits a machine outside that subnet or on a custom port.

Enter the LAN access code or API key if the machine requires one, then **Test connection** and **Add**. The test never starts anything on the machine. Settings specific to each family (ports, LAN mode, firmware) are described in the [operations guide](../../../poc/README.md) and the [protocol guides](../../protocols/README.md) (in French).

![Add a machine: local network detection or manual entry by type](../images/en/ajout-machine.webp)

## Update

The script installation provides the `fabcore` command (`fabcore help` lists everything).

```bash
fabcore update --check   # see whether a new version exists, without changing anything
fabcore update           # back up, update, restart and check
```

If the new version does not answer within 90 seconds, FabCore rolls back on its own to the previous version and its data. After a successful update, `fabcore rollback` lets you go back manually. The interface also announces when a new version is available.

With Docker Compose, follow the operations section of the [Docker guide](../../DOCKER.md).

## Back up and restore

| Command | Purpose |
| --- | --- |
| `fabcore backup` | Timestamped archive of data, keys and the PostgreSQL database if any |
| `fabcore backups` | List of backups (the last 10 are kept) |
| `fabcore restore <archive>` | Restores a backup after confirmation, saving the current state first |

Backups live in `.fabcore-backups` inside the FabCore folder. **Copy them off the server too.** They contain secrets (machine access codes, encryption keys): protect them like a password.

## Move to PostgreSQL (optional)

By default FabCore stores its data in a `state.json` file. For a larger fleet, `fabcore database setup` installs a local PostgreSQL, imports the data and switches the service. For an existing database, see the [operations guide](../../../poc/README.md#passer-de-statejson-à-postgresql-mig-04) (in French).

## Install the local slicer (optional)

The local slicer prepares an STL or 3MF model for a printer directly in the Library, without Internet access or other software. It relies on OrcaSlicer 2.5.4 (AGPL-3.0 licence) and needs about 2 more vCPUs, 1.5 GB more RAM and 1.5 GB of disk ([study](../../research/SLICER-ORCASLICER.md), in French). It is not installed by default.

On a script installation (Debian 12 or 13, Ubuntu 24.04, x86_64 or aarch64 processor):

```bash
sudo fabcore slicer install
```

The command installs the graphics libraries it needs (GTK, WebKitGTK, Mesa; no screen is used), downloads the official OrcaSlicer AppImage and checks the SHA-256 digest published by GitHub, then fetches the printer profiles of the same version. It then slices a 20 mm test cube and only enables the module if that works. FabCore restarts for a few seconds. The **Prepare for a machine** button then appears in the Library.

- Without Internet access on the server: on another computer, download `OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.5.4.AppImage` (or the `aarch64` one) from the [release page](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4) and the `v2.5.4.tar.gz` source archive, copy them into a folder and run `sudo fabcore slicer install --from <folder>`. Compare the digest shown with the one on the release page.
- `fabcore slicer check` runs a test slice again; `fabcore doctor` shows whether the slicer is installed.
- `sudo fabcore slicer remove` disables and deletes the slicer; files already sliced stay in the Library.
- Limits can be set in `/etc/fabcore/slicer.env`: `FABCORE_SLICER_MEMORY_MB` (1024 by default) and `FABCORE_SLICER_TIMEOUT_S` (600 by default).
- With Docker Compose, the local slicer is not available yet.

## Troubleshooting

| Situation | What to do |
| --- | --- |
| Activation token expired | `fabcore setup-token rotate` |
| Administrator password forgotten | `fabcore account reset-password <username>` on the server |
| 2FA phone and recovery codes lost | `fabcore account reset-2fa <username>` |
| FabCore no longer answers | `fabcore doctor` (read-only check), then `fabcore logs --errors` |
| A machine stays “Offline” | Check that it is powered on, that the server reaches it on the local network and that its LAN mode is on; open **Machine logs** on its page |
| Error 413 when uploading a file | The reverse proxy limits the size: allow 512 MB ([reverse proxy guide](../../REVERSE-PROXY.md)) |

To ask for help, open an [issue](https://github.com/enamaryn/FabCORE/issues/new/choose) with the output of `fabcore doctor`, **without any secret**. Security vulnerabilities are reported privately: see [SECURITY.md](../../../SECURITY.md).
